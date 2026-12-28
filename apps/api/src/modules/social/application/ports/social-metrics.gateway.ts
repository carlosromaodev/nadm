import type { SocialPlatform } from '../../domain/social-account';
export type LookupResult = { status: 'PENDING'; snapshotId?: string } | { status: 'READY'; followers: bigint } | { status: 'FAILED'; errorCode: string };
/**
 * O que um fornecedor devolve ao arrancar uma consulta.
 *
 * Há dois tipos de fornecedor, e a porta tem de aceitar os dois: alguns abrem
 * um *snapshot* e respondem depois (`snapshotId`), e um raspador síncrono
 * responde com a contagem na mesma chamada (`followers`). Fingir que o síncrono
 * é assíncrono obrigava a guardar um estado pendente que já não existe.
 */
export type LookupStart = { snapshotId: string } | { followers: bigint };
/** Só códigos controlados atravessam a porta; nunca o corpo, URL ou token externo. */
export class SocialProviderError extends Error {
  constructor(readonly code: 'PROVIDER_AUTH' | 'PROVIDER_RATE_LIMIT' | 'INVALID_SNAPSHOT' | 'PROVIDER_UNAVAILABLE') {
    super(code);
  }
}
export abstract class SocialMetricsGateway {
  abstract readonly available: boolean;
  /** Identifica o fornecedor no encaminhamento da cadeia e no registo. Nunca um segredo. */
  readonly key: string = 'unknown';
  /**
   * Capacidade por rede. O valor por omissao conserva gateways antigos que
   * servem todas as redes quando estao activos; gateways selectivos substituem
   * este metodo.
   */
  supports(_platform: SocialPlatform): boolean { return this.available; }
  /**
   * `fast` responde com a contagem na mesma chamada; `snapshot` abre uma recolha
   * para acompanhar depois. É o que decide quem pode entrar numa corrida: pôr um
   * `snapshot` a correr contra um `fast` não adianta nada, porque ele devolve um
   * identificador e não um número.
   */
  readonly mode: 'fast' | 'snapshot' = 'snapshot';
  /**
   * `free` pode ser tentado em paralelo com outros; `paid` cobra mesmo quando
   * perde a corrida, e por isso só entra em paralelo se o operador o disser.
   */
  readonly cost: 'free' | 'paid' = 'paid';
  abstract start(platform: SocialPlatform, profileUrl: string): Promise<LookupStart>;
  abstract poll(platform: SocialPlatform, snapshotId: string, handle: string): Promise<LookupResult>;
}
