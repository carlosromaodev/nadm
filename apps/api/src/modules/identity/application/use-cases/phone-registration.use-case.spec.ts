import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BusinessRuleError, ForbiddenActionError, ResourceConflictError } from '@/core/errors/domain-error';
import { makeTestContext, type TestContext } from '@/shared/testing/test-context';
import { FakeSmsGateway } from '@/modules/sms/infra/fake-sms.gateway';
import { DevSessionRepository, type CreateDevIdentity } from '../ports/dev-session.repository';
import { PhoneRegistrationsRepository, type PhoneRegistration } from '../ports/phone-registration.repository';
import { SecureRegistrationCodes } from '../../infra/registration-codes';
import { CompletePhoneRegistrationUseCase, RequestRegistrationSmsUseCase } from './phone-registration.use-case';
import { completePhoneRegistrationSchema } from '../../http/phone-registration.controller';

class MemoryRegistrations extends PhoneRegistrationsRepository {
  rows = new Map<string, PhoneRegistration>();
  async lock() {}
  async find(id: string) { return this.rows.get(id) ?? null; }
  async recent(phone: string, ipHash: string, since: Date) { return [...this.rows.values()].filter(row => row.createdAt >= since && (row.phone === phone || row.ipHash === ipHash)); }
  async supersede(phone: string) { for (const row of this.rows.values()) if (row.phone === phone && ['PENDING', 'SENT'].includes(row.status)) row.status = 'SUPERSEDED'; }
  async save(row: PhoneRegistration) { this.rows.set(row.id, { ...row }); }
  async markSent(id: string, status: 'SENT' | 'FAILED') { const row = this.rows.get(id)!; if (row.status === 'PENDING') row.status = status; }
}
class MemorySessions extends DevSessionRepository {
  constructor(private readonly ctx: TestContext) { super(); }
  async create(input: CreateDevIdentity) {
    this.ctx.seedUser({ id: input.userId, phone: input.phone, displayName: input.displayName });
    await this.ctx.users.setVerificationLevel(input.userId, 'NONE');
    this.ctx.db.accounts.set(input.accountId, { id: input.accountId, ownerUserId: input.userId, type: 'INDIVIDUAL', legalName: null, taxId: null });
  }
}
describe('registo com SMS: códigos de uso único, sem autenticação simulada', () => {
  let ctx: TestContext, rows: MemoryRegistrations, sms: FakeSmsGateway, codes: SecureRegistrationCodes;
  let enabled: boolean, start: RequestRegistrationSmsUseCase, complete: CompletePhoneRegistrationUseCase;
  const phone = '+244923444555';
  const input = (challengeId: string, code = '123456') => ({ challengeId, code, displayName: 'Ana', role: 'CREATOR' as const });
  beforeEach(() => {
    ctx = makeTestContext(); rows = new MemoryRegistrations(); sms = new FakeSmsGateway(); enabled = true;
    codes = new SecureRegistrationCodes(undefined, true); vi.spyOn(codes, 'create').mockReturnValue('123456');
    const policy = { isEnabled: () => enabled };
    start = new RequestRegistrationSmsUseCase(ctx.transactions, rows, codes, sms, policy, ctx.ids, ctx.clock);
    complete = new CompletePhoneRegistrationUseCase(ctx.transactions, rows, codes, policy, new MemorySessions(ctx), ctx.users, ctx.ids, ctx.clock, ctx.auditLog);
  });
  it('usa o gateway existente, armazena hash e distingue simulação de confirmação real', async () => {
    const challenge = await start.execute({ phone: '923 444 555', ip: 'local' });
    expect(sms.sent).toEqual([{ to: phone, message: expect.stringContaining('123456') }]);
    expect(challenge).toMatchObject({ simulated: true, demoCode: '123456' });
    const row = rows.rows.get(challenge.challengeId)!;
    expect(row.codeHash).not.toContain('123456'); expect(row.ipHash).not.toContain('local');
    const account = await complete.execute(input(challenge.challengeId));
    expect(account).toMatchObject({ phoneVerified: false, developmentOnly: true });
    expect((await ctx.users.findById(account.userId))?.verificationLevel).toBe('NONE');
    expect((await ctx.accounts.findIndividualByUser(account.userId))?.type).toBe('INDIVIDUAL');
    expect(rows.rows.get(challenge.challengeId)).toMatchObject({ status: 'USED', codeHash: '' });
    const audit = JSON.stringify(ctx.db.auditLog);
    expect(audit).not.toContain(phone); expect(audit).not.toContain('123456');
  });
  it('código aceite uma vez nunca permite criar outra conta ou entrar na já existente', async () => {
    const challenge = await start.execute({ phone, ip: 'local' });
    await complete.execute(input(challenge.challengeId));
    await expect(complete.execute(input(challenge.challengeId))).rejects.toThrow(BusinessRuleError);
    expect(ctx.db.users.size).toBe(1);
  });
  it('guarda cada tentativa falhada e bloqueia à quinta, mesmo com código correcto depois', async () => {
    const challenge = await start.execute({ phone, ip: 'local' });
    for (let i = 0; i < 5; i++) await expect(complete.execute(input(challenge.challengeId, '000000'))).rejects.toThrow(BusinessRuleError);
    expect(rows.rows.get(challenge.challengeId)?.attempts).toBe(5);
    await expect(complete.execute(input(challenge.challengeId))).rejects.toThrow(BusinessRuleError);
    expect(ctx.db.users.size).toBe(0);
  });
  it('expira aos cinco minutos', async () => {
    const challenge = await start.execute({ phone, ip: 'local' });
    ctx.clock.advanceMs(300_000);
    await expect(complete.execute(input(challenge.challengeId))).rejects.toThrow(BusinessRuleError);
  });
  it('limita reenvio a 60s por número, independentemente do IP, e invalida o anterior', async () => {
    const first = await start.execute({ phone, ip: 'one' });
    await expect(start.execute({ phone, ip: 'two' })).rejects.toThrow(BusinessRuleError);
    expect(sms.sent).toHaveLength(1);
    ctx.clock.advanceMs(60_000);
    const second = await start.execute({ phone, ip: 'two' });
    await expect(complete.execute(input(first.challengeId))).rejects.toThrow(BusinessRuleError);
    expect((await complete.execute(input(second.challengeId))).userId).toBeDefined();
  });
  it('limita três envios por hora mesmo mudando de IP', async () => {
    for (let i = 0; i < 3; i++) { await start.execute({ phone, ip: `ip-${i}` }); ctx.clock.advanceMs(60_000); }
    await expect(start.execute({ phone, ip: 'another' })).rejects.toThrow(BusinessRuleError);
    expect(sms.sent).toHaveLength(3);
  });
  it('não confirma contas existentes nem expõe ou copia o utilizador delas', async () => {
    ctx.seedUser({ id: 'owner', phone, displayName: 'Dona' });
    const challenge = await start.execute({ phone, ip: 'local' });
    await expect(complete.execute(input(challenge.challengeId))).rejects.toThrow(ResourceConflictError);
    await expect(complete.execute(input(challenge.challengeId))).rejects.toThrow(BusinessRuleError);
    expect(rows.rows.get(challenge.challengeId)?.codeHash).toBe('');
    expect(ctx.db.users.size).toBe(1); expect((await ctx.users.findById('owner'))?.displayName).toBe('Dona');
  });
  it('falha de fornecedor não devolve código, não verifica e não repete o envio', async () => {
    vi.spyOn(sms, 'send').mockRejectedValue(new Error('secret provider token'));
    await expect(start.execute({ phone, ip: 'local' })).rejects.toThrow('Não foi possível enviar o SMS');
    expect(sms.send).toHaveBeenCalledTimes(1);
    const row = [...rows.rows.values()][0]; expect(row.status).toBe('FAILED');
    await expect(complete.execute(input(row.id))).rejects.toThrow(BusinessRuleError);
  });
  it('envio real não mostra demoCode, confirma PHONE e não eleva IDENTITY', async () => {
    const gateway = { provider: 'ombala', send: vi.fn().mockResolvedValue({ providerReference: 'message' }) };
    const realCodes = new SecureRegistrationCodes('a'.repeat(32), false); vi.spyOn(realCodes, 'create').mockReturnValue('123456');
    start = new RequestRegistrationSmsUseCase(ctx.transactions, rows, realCodes, gateway, { isEnabled: () => true }, ctx.ids, ctx.clock);
    complete = new CompletePhoneRegistrationUseCase(ctx.transactions, rows, realCodes, { isEnabled: () => true }, new MemorySessions(ctx), ctx.users, ctx.ids, ctx.clock, ctx.auditLog);
    const challenge = await start.execute({ phone, ip: 'local' });
    expect(challenge.simulated).toBe(false); expect(challenge).not.toHaveProperty('demoCode');
    const account = await complete.execute(input(challenge.challengeId));
    expect(account.phoneVerified).toBe(true); expect((await ctx.users.findById(account.userId))?.verificationLevel).toBe('PHONE');
  });
  it('sem segredo seguro não envia SMS real', async () => {
    const gateway = { provider: 'ombala', send: vi.fn() };
    start = new RequestRegistrationSmsUseCase(ctx.transactions, rows, new SecureRegistrationCodes(undefined, false), gateway, { isEnabled: () => true }, ctx.ids, ctx.clock);
    await expect(start.execute({ phone, ip: 'local' })).rejects.toThrow('REGISTRATION_OTP_SECRET');
    expect(gateway.send).not.toHaveBeenCalled();
  });
  it('recusa em produção, telefone inválido, código forjado e campos de autoridade', async () => {
    await expect(start.execute({ phone: '+351123456789', ip: 'local' })).rejects.toThrow(BusinessRuleError);
    await expect(complete.execute(input('unknown'))).rejects.toThrow(BusinessRuleError);
    expect(completePhoneRegistrationSchema.safeParse({ ...input('11111111-1111-4111-8111-111111111111'), userId: 'owner', phoneVerified: true }).success).toBe(false);
    enabled = false;
    await expect(start.execute({ phone, ip: 'local' })).rejects.toThrow(ForbiddenActionError);
    await expect(complete.execute(input('unknown'))).rejects.toThrow(ForbiddenActionError);
    expect(sms.sent).toHaveLength(0);
  });
});
