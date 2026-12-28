import { BusinessRuleError } from '@/core/errors/domain-error';
import { SmsGateway, type SmsReceipt } from '../application/ports/sms.gateway';
export interface OmbalaOptions { baseUrl: string; token: string; sender: string; }
export function normalizeAngolanSmsPhone(phone: string): string {
  const clean = phone.replace(/[\s()-]/g, '');
  const local = clean.replace(/^(?:\+244|00244|244)/, '');
  if (!/^9\d{8}$/.test(local)) throw new BusinessRuleError('Número angolano inválido para SMS.');
  return local;
}
function messageId(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const id = row.id ?? row.message_id ?? row.messageId ?? row.uuid;
  return typeof id === 'string' || typeof id === 'number' ? String(id) : row.data ? messageId(row.data) : null;
}
/** Contrato existente em uorconnect/backend/src/modules/sms/http/sms.routes.ts. */
export class OmbalaSmsGateway extends SmsGateway {
  readonly provider = 'ombala';
  constructor(private readonly options: OmbalaOptions, private readonly http: typeof fetch = fetch) { super(); }
  async send(input: { to: string; message: string }): Promise<SmsReceipt> {
    const to = normalizeAngolanSmsPhone(input.to);
    if (!input.message.trim() || input.message.length > 480) throw new BusinessRuleError('Mensagem SMS inválida ou demasiado longa.');
    try {
      const response = await this.http(`${this.options.baseUrl.replace(/\/$/, '')}/v1/messages`, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15_000),
        headers: { Authorization: `Token ${this.options.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: this.options.sender, to, message: input.message }),
      });
      if (!response.ok) throw new Error('SMS_PROVIDER_UNAVAILABLE');
      // Há respostas de aceitação sem JSON; nunca devolvemos o payload bruto.
      const raw = await response.text();
      let payload: unknown = null;
      try { payload = raw ? JSON.parse(raw) as unknown : null; } catch { /* Sem referência. */ }
      if (payload && typeof payload === 'object') {
        const row = payload as Record<string, unknown>;
        if (row.success === false || row.error || row.status === 'failed') throw new Error('SMS_PROVIDER_UNAVAILABLE');
      }
      return { providerReference: messageId(payload) };
    } catch {
      // Sem telefone, token, conteúdo ou texto externo em erros/logs.
      throw new Error('Não foi possível confirmar a aceitação do SMS pela Ombala.');
    }
  }
}
