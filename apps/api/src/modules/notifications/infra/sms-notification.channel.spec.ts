import { describe, expect, it } from 'vitest';
import { FixedClock } from '@/core/clock/clock';
import { BusinessRuleError } from '@/core/errors/domain-error';
import { FakeSmsGateway } from '@/modules/sms/infra/fake-sms.gateway';
import { FakeNotificationChannel } from './fake-notification.channel';
import { SmsNotificationChannel } from './sms-notification.channel';
import type { SendInput } from '../application/ports/notification-channel';
import { makeTestContext } from '@/shared/testing/test-context';
import { makeJourney } from '@/shared/testing/deal-journey';
import { DispatchOutboxUseCase } from '../application/use-cases/dispatch-outbox.use-case';
import { NotificationPlanner } from '../application/use-cases/notification-planner';
const input: SendInput = { kind: 'SMS', template: 'deal.created', data: { reference: 'DM-123', brief: 'private content' },
  to: { userId: 'creator', phone: '+244923456789', email: null, displayName: 'Creator' }, idempotencyKey: 'event:creator:SMS' };
describe('notificações SMS', () => {
  it('envia só templates permitidos e não inclui conteúdo privado', async () => {
    const sms = new FakeSmsGateway(), clock = new FixedClock();
    const channel = new SmsNotificationChannel(sms, new FakeNotificationChannel(clock), clock);
    await channel.send(input);
    expect(sms.sent).toEqual([{ to: '+244923456789', message: 'NaDM: tens um novo pedido DM-123. Abre a app para consultar os detalhes.' }]);
    await expect(channel.send({ ...input, template: 'message.created' })).rejects.toThrow(BusinessRuleError);
    expect(sms.sent).toHaveLength(1);
  });
  it('mantém os restantes canais simulados, sem os apresentar como Ombala', async () => {
    const sms = new FakeSmsGateway(), clock = new FixedClock(), fake = new FakeNotificationChannel(clock);
    const channel = new SmsNotificationChannel(sms, fake, clock);
    await channel.send({ ...input, kind: 'PUSH' });
    expect(fake.sent).toHaveLength(1); expect(sms.sent).toHaveLength(0);
    expect(channel.providerFor('PUSH')).toBe('fake');
  });
  it('o outbox despacha SMS uma só vez mesmo ao executar duas vezes', async () => {
    const ctx = makeTestContext(); ctx.seedUser({ id: 'buyer' }); ctx.seedCreator({ id: 'creator', phone: '+244923111111' }); ctx.seedOffer({ id: 'offer-1', profileId: 'profile-creator' });
    const sms = new FakeSmsGateway();
    const channel = new SmsNotificationChannel(sms, new FakeNotificationChannel(ctx.clock), ctx.clock);
    const dispatch = new DispatchOutboxUseCase(ctx.transactions, ctx.outboxQueue, ctx.notifications, new NotificationPlanner(ctx.deals, ctx.profiles), channel, ctx.users, ctx.ids, ctx.clock);
    await makeJourney(ctx).advanceTo('PROPOSED');
    await dispatch.execute(); await dispatch.execute();
    expect(sms.sent).toHaveLength(1); expect(sms.sent[0].to).toBe('+244923111111');
  });
});
