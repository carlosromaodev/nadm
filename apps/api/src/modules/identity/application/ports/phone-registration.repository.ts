import type { TxContext } from '@/shared/application/transaction';
export interface PhoneRegistration {
  id: string; phone: string; ipHash: string; codeHash: string; provider: string;
  status: 'PENDING' | 'SENT' | 'FAILED' | 'USED' | 'SUPERSEDED'; attempts: number;
  createdAt: Date; expiresAt: Date;
}
export abstract class PhoneRegistrationsRepository {
  abstract lock(key: string, tx: TxContext): Promise<void>;
  abstract find(id: string, tx: TxContext): Promise<PhoneRegistration | null>;
  abstract recent(phone: string, ipHash: string, since: Date, tx: TxContext): Promise<PhoneRegistration[]>;
  abstract supersede(phone: string, tx: TxContext): Promise<void>;
  abstract save(row: PhoneRegistration, tx?: TxContext): Promise<void>;
  abstract markSent(id: string, status: 'SENT' | 'FAILED'): Promise<void>;
}
export abstract class RegistrationCodes {
  abstract readonly available: boolean;
  abstract create(): string;
  abstract digest(value: string): string;
  abstract matches(value: string, digest: string): boolean;
}
