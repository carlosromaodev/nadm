export interface SmsReceipt { providerReference: string | null; }
export abstract class SmsGateway {
  abstract readonly provider: string;
  /** Aceite pelo fornecedor não significa entregue ao telefone. Não repetir automaticamente. */
  abstract send(input: { to: string; message: string }): Promise<SmsReceipt>;
}
