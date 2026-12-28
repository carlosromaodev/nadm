import { Injectable } from '@nestjs/common';
import { Clock } from '@/core/clock/clock';
import { BusinessRuleError, ForbiddenActionError, ResourceConflictError, ResourceNotFoundError } from '@/core/errors/domain-error';
import { SmsGateway } from '@/modules/sms/application/ports/sms.gateway';
import { AuditLogRepository } from '@/shared/application/ports/audit-log.repository';
import { IdGenerator } from '@/shared/application/ports/id-generator';
import { TransactionRunner } from '@/shared/application/transaction';
import { normalizePhone } from '../../domain/user';
import { DevSessionPolicy, DevSessionRepository } from '../ports/dev-session.repository';
import { UsersRepository } from '../ports/identity.repository';
import { PhoneRegistrationsRepository, RegistrationCodes, type PhoneRegistration } from '../ports/phone-registration.repository';
const TTL = 5 * 60_000;
const invalid = () => new BusinessRuleError('Código inválido, expirado ou já utilizado. Pede um novo código.');

@Injectable()
export class RequestRegistrationSmsUseCase {
  constructor(private readonly transactions: TransactionRunner, private readonly registrations: PhoneRegistrationsRepository,
    private readonly codes: RegistrationCodes, private readonly sms: SmsGateway, private readonly policy: DevSessionPolicy,
    private readonly ids: IdGenerator, private readonly clock: Clock) {}
  async execute(input: { phone: string; ip: string }) {
    if (!this.policy.isEnabled()) throw new ForbiddenActionError('O registo está disponível apenas no ambiente de desenvolvimento (DP-01).');
    if (!this.codes.available) throw new BusinessRuleError('Configura REGISTRATION_OTP_SECRET antes de enviar códigos reais.');
    const phone = normalizePhone(input.phone);
    if (!/^\+2449\d{8}$/.test(phone)) throw new BusinessRuleError('Indica um número angolano com nove algarismos.');
    const now = this.clock.now(), ipHash = this.codes.digest(`ip:${input.ip}`), code = this.codes.create(), id = this.ids.next();
    const row: PhoneRegistration = { id, phone, ipHash, codeHash: this.codes.digest(`${id}:${code}`), provider: this.sms.provider,
      status: 'PENDING', attempts: 0, createdAt: now, expiresAt: new Date(now.getTime() + TTL) };
    await this.transactions.run(async tx => {
      // Ordem estável e limites independentes: trocar de IP não contorna o limite do número.
      await this.registrations.lock(`registration-ip:${ipHash}`, tx);
      await this.registrations.lock(`registration-phone:${phone}`, tx);
      const recent = await this.registrations.recent(phone, ipHash, new Date(now.getTime() - 86_400_000), tx);
      const phoneRows = recent.filter(item => item.phone === phone), ipRows = recent.filter(item => item.ipHash === ipHash);
      const hour = (item: PhoneRegistration) => now.getTime() - item.createdAt.getTime() < 3_600_000;
      if (phoneRows.some(item => now.getTime() - item.createdAt.getTime() < 60_000) || phoneRows.filter(hour).length >= 3 ||
        phoneRows.length >= 5 || ipRows.filter(hour).length >= 20 || ipRows.length >= 100)
        throw new BusinessRuleError('Demasiados pedidos de código. Aguarda antes de tentar novamente.');
      await this.registrations.supersede(phone, tx); await this.registrations.save(row, tx);
    });
    try {
      await this.sms.send({ to: phone, message: `NaDM: o teu codigo de registo e ${code}. Expira em 5 minutos. Nao partilhes este codigo.` });
      await this.registrations.markSent(id, 'SENT');
    } catch {
      await this.registrations.markSent(id, 'FAILED');
      throw new BusinessRuleError('Não foi possível enviar o SMS. Aguarda um minuto antes de pedir outro; não repetimos envios automaticamente.');
    }
    return { challengeId: id, expiresAt: row.expiresAt.toISOString(), resendAt: new Date(now.getTime() + 60_000).toISOString(),
      simulated: this.sms.provider === 'fake', ...(this.sms.provider === 'fake' ? { demoCode: code } : {}) };
  }
}

/** Confirma o telefone e cria uma conta NOVA. Não entra numa conta existente e não substitui T-A. */
@Injectable()
export class CompletePhoneRegistrationUseCase {
  constructor(private readonly transactions: TransactionRunner, private readonly registrations: PhoneRegistrationsRepository,
    private readonly codes: RegistrationCodes, private readonly policy: DevSessionPolicy, private readonly sessions: DevSessionRepository,
    private readonly users: UsersRepository, private readonly ids: IdGenerator, private readonly clock: Clock,
    private readonly audit: AuditLogRepository) {}
  async execute(input: { challengeId: string; code: string; displayName: string; role: 'BUYER' | 'CREATOR' }) {
    if (!this.policy.isEnabled()) throw new ForbiddenActionError('O registo está disponível apenas em desenvolvimento (DP-01).');
    const displayName = input.displayName.trim();
    if (displayName.length < 2 || displayName.length > 80 || !/^\d{6}$/.test(input.code)) throw invalid();
    const result = await this.transactions.run(async tx => {
      await this.registrations.lock(`registration-challenge:${input.challengeId}`, tx);
      const first = await this.registrations.find(input.challengeId, tx);
      if (!first) return null;
      await this.registrations.lock(`registration-phone:${first.phone}`, tx);
      const row = await this.registrations.find(input.challengeId, tx);
      if (!row || row.status !== 'SENT' || row.expiresAt <= this.clock.now() || row.attempts >= 5) return null;
      if (!this.codes.matches(`${row.id}:${input.code}`, row.codeHash)) {
        await this.registrations.save({ ...row, attempts: row.attempts + 1, codeHash: row.attempts === 4 ? '' : row.codeHash }, tx); return null;
      }
      if (await this.users.findByPhone(row.phone, tx)) {
        // O código foi válido: consome-o também quando a conta já existe.
        // A resposta sai fora da transacção para não reverter esta invalidação.
        await this.registrations.save({ ...row, status: 'USED', codeHash: '', attempts: row.attempts + 1 }, tx);
        return { conflict: true as const };
      }
      const userId = this.ids.next();
      await this.sessions.create({ userId, accountId: this.ids.next(), displayName, phone: row.phone, role: input.role }, tx);
      const phoneVerified = row.provider === 'ombala';
      if (phoneVerified) await this.users.setVerificationLevel(userId, 'PHONE', tx);
      await this.registrations.save({ ...row, status: 'USED', codeHash: '', attempts: row.attempts + 1 }, tx);
      await this.audit.record({ actorUserId: userId, actorKind: 'USER', action: 'identity.phone_registration',
        subjectType: 'User', subjectId: userId, metadata: { role: input.role, phoneVerified, developmentOnly: true } }, tx);
      return { userId, displayName, role: input.role, phoneVerified, developmentOnly: true as const };
    });
    if (!result) throw invalid();
    if ('conflict' in result) throw new ResourceConflictError('Este número já tem uma conta. O registo não permite entrar nessa conta.');
    return result;
  }
}

@Injectable()
export class UpdateRegistrationNameUseCase {
  constructor(private readonly transactions: TransactionRunner, private readonly users: UsersRepository, private readonly audit: AuditLogRepository) {}
  async execute(actorUserId: string, displayName: string) {
    const name = displayName.trim();
    if (name.length < 2 || name.length > 80) throw new BusinessRuleError('Indica um nome entre 2 e 80 caracteres.');
    return this.transactions.run(async tx => {
      const user = await this.users.findById(actorUserId, tx);
      if (!user || user.status !== 'ACTIVE') throw new ResourceNotFoundError('Utilizador', 'me');
      await this.users.setDisplayName(actorUserId, name, tx);
      await this.audit.record({ actorUserId, actorKind: 'USER', action: 'identity.name_updated', subjectType: 'User', subjectId: actorUserId, metadata: {} }, tx);
      return { displayName: name };
    });
  }
}
