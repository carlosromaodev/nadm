import { SmsGateway } from '../application/ports/sms.gateway';
export class FakeSmsGateway extends SmsGateway {
  readonly provider = 'fake';
  readonly sent: { to: string; message: string }[] = [];
  async send(input: { to: string; message: string }) {
    this.sent.push({ ...input }); return { providerReference: `fake-sms:${this.sent.length}` };
  }
}
