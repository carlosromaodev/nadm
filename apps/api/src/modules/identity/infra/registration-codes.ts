import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { RegistrationCodes } from '../application/ports/phone-registration.repository';
export class SecureRegistrationCodes extends RegistrationCodes {
  readonly available: boolean;
  private readonly secret: string;
  constructor(secret: string | undefined, fake: boolean) {
    super(); this.available = Boolean(secret) || fake;
    this.secret = secret ?? 'nadm-local-fake-registration-not-for-real-sms';
  }
  create() { return randomInt(0, 1_000_000).toString().padStart(6, '0'); }
  digest(value: string) { return createHmac('sha256', this.secret).update(value).digest('hex'); }
  matches(value: string, digest: string) {
    const expected = Buffer.from(digest, 'hex'), actual = Buffer.from(this.digest(value), 'hex');
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }
}
