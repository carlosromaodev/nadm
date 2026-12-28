import { Clock } from '@/core/clock/clock';
import { BusinessRuleError } from '@/core/errors/domain-error';
import { SmsGateway } from '@/modules/sms/application/ports/sms.gateway';
import { NotificationChannel, type SendInput } from '../application/ports/notification-channel';
import type { ChannelKind } from '../domain/notification';
/** Apenas SMS reais; os outros canais mantêm o adaptador seleccionado, identificado no registo. */
export class SmsNotificationChannel extends NotificationChannel {
  readonly provider = 'routed';
  constructor(private readonly sms: SmsGateway, private readonly other: NotificationChannel, private readonly clock: Clock) { super(); }
  providerFor(kind: ChannelKind) { return kind === 'SMS' ? this.sms.provider : this.other.providerFor(kind); }
  supports(kind: ChannelKind) { return kind === 'SMS' || this.other.supports(kind); }
  async send(input: SendInput) {
    if (input.kind !== 'SMS') return this.other.send(input);
    const reference = input.data.reference?.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 32) || '';
    const messages: Record<string, string> = {
      'deal.created': `NaDM: tens um novo pedido${reference ? ` ${reference}` : ''}. Abre a app para consultar os detalhes.`,
      'deal.accepted': `NaDM: o teu pedido${reference ? ` ${reference}` : ''} foi aceite. Acompanha a entrega na app.`,
      'payout.paid': 'NaDM: o teu levantamento foi confirmado. Consulta o estado e os movimentos na carteira.',
    };
    const message = messages[input.template];
    if (!message) throw new BusinessRuleError('Este tipo de notificação não permite SMS.');
    const receipt = await this.sms.send({ to: input.to.phone, message });
    return { ...receipt, deliveredAt: this.clock.now() };
  }
}
