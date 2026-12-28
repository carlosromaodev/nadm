import { SocialMetricsGateway, SocialProviderError, type LookupResult, type LookupStart } from '../application/ports/social-metrics.gateway';
import type { SocialPlatform } from '../domain/social-account';
import { normalizeSocialHandle, socialHandleFromProfileUrl } from '../domain/social-account';

/**
 * Apify — segundo fornecedor de contagens públicas.
 *
 * Contrato: `POST /v2/acts/{actor}/run-sync-get-dataset-items?token=…` corre o
 * *actor* e devolve os itens do dataset **na mesma resposta**. É por isso um
 * fornecedor síncrono: não abre snapshot, não precisa de acompanhamento, e a
 * porta devolve logo `{ followers }`.
 *
 * O actor de cada rede é configuração, não código: há vários no mercado e mudam
 * de dono. Sem actor configurado para uma rede, este fornecedor declara-se
 * indisponível para ela e a cadeia passa ao seguinte.
 */

export interface ApifyOptions {
  token: string;
  actors: Partial<Record<SocialPlatform, string>>;
  /** Compatibilidade com a configuração anterior. */
  inputShape?: 'urls' | 'usernames';
  /** O contrato dos actores varia; a forma é escolhida rede a rede. */
  inputShapes?: Partial<Record<SocialPlatform, 'urls' | 'usernames'>>;
  /** Evita que um actor com preço por resultado ultrapasse o tecto do operador. */
  maxTotalChargeUsd?: number;
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

/** Só inteiros exactos. Uma abreviação («48.2K») não é uma contagem. */
export function exactCount(value: unknown): bigint | null {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value >= 0 ? BigInt(value) : null;
  if (typeof value === 'string' && /^\d{1,16}$/.test(value)) return BigInt(value);
  return null;
}

/**
 * A contagem no item do dataset, qualquer que seja o nome que o actor lhe dê.
 * Se o item identificar a conta e ela não for a pedida, é erro e não resultado.
 */
export function extractApifyFollowers(platform: SocialPlatform, payload: unknown, handle: string): LookupResult {
  const items = Array.isArray(payload) ? payload : [payload];
  const row = items.map(record).find(item => item !== null);
  if (!row) return { status: 'FAILED', errorCode: 'INVALID_RESPONSE' };
  if (row.error || row.errorMessage) return { status: 'FAILED', errorCode: 'PROFILE_UNAVAILABLE' };

  const identity = row.username ?? row.userName ?? row.handle ?? row.uniqueId ?? row.profileName;
  if (typeof identity === 'string' && identity.trim()) {
    try { if (normalizeSocialHandle(platform, identity) !== handle) return { status: 'FAILED', errorCode: 'PROFILE_MISMATCH' }; }
    catch { return { status: 'FAILED', errorCode: 'PROFILE_MISMATCH' }; }
  }

  const nested = record(row.authorMeta) ?? record(row.stats) ?? record(row.user);
  const keys = platform === 'youtube'
    ? ['subscriberCount', 'subscribersCount', 'subscriber_count', 'subscribers_count', 'subscribers']
    : ['followersCount', 'followers_count', 'followerCount', 'follower_count', 'followers', 'fans'];
  const value = keys.map(key => row[key] ?? nested?.[key]).find(item => item !== undefined && item !== null);
  const count = exactCount(value);
  return count === null ? { status: 'FAILED', errorCode: 'COUNT_UNAVAILABLE' } : { status: 'READY', followers: count };
}

export class ApifySocialMetricsGateway extends SocialMetricsGateway {
  readonly key = 'apify';
  readonly mode = 'fast' as const;
  readonly cost = 'paid' as const;
  constructor(private readonly options: ApifyOptions, private readonly http: typeof fetch = fetch) { super(); }

  get available(): boolean {
    return !!this.options.token && Object.values(this.options.actors).some(actor => !!actor);
  }

  supports(platform: SocialPlatform): boolean {
    return !!this.options.token && !!this.options.actors[platform];
  }

  async start(platform: SocialPlatform, profileUrl: string): Promise<LookupStart> {
    const actor = this.options.actors[platform];
    if (!actor) throw new SocialProviderError('PROVIDER_UNAVAILABLE');
    const handle = handleFromUrl(platform, profileUrl);

    // O `~` é a forma que a Apify usa para `utilizador/actor` no caminho.
    const path = encodeURIComponent(actor).replace(/%2F/gi, '~').replace(/%7E/gi, '~');
    const inputShape = this.options.inputShapes?.[platform] ?? this.options.inputShape ?? 'urls';
    const body = inputShape === 'usernames'
      ? { usernames: [handle], resultsLimit: 1 }
      : { directUrls: [profileUrl], resultsLimit: 1 };

    const query = new URLSearchParams({ clean: 'true', limit: '1', maxItems: '1' });
    if (this.options.maxTotalChargeUsd !== undefined)
      query.set('maxTotalChargeUsd', String(this.options.maxTotalChargeUsd));

    const response = await this.http(`https://api.apify.com/v2/acts/${path}/run-sync-get-dataset-items?${query}`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(90_000),
      headers: { Authorization: `Bearer ${this.options.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new SocialProviderError(response.status === 401 || response.status === 403 ? 'PROVIDER_AUTH'
      : response.status === 429 ? 'PROVIDER_RATE_LIMIT' : 'PROVIDER_UNAVAILABLE');

    const payload = await response.json() as unknown;
    const result = extractApifyFollowers(platform, payload, handle);
    // Um síncrono que não traz contagem falhou: a cadeia tem de poder seguir.
    if (result.status !== 'READY') throw new SocialProviderError('PROVIDER_UNAVAILABLE');
    return { followers: result.followers };
  }

  /** Não há snapshot a acompanhar: o resultado veio no arranque. */
  async poll(): Promise<LookupResult> {
    return { status: 'FAILED', errorCode: 'INVALID_SNAPSHOT' };
  }
}

/** O `@` a partir do URL que o domínio construiu — e recusa qualquer outro. */
export function handleFromUrl(platform: SocialPlatform, profileUrl: string): string {
  return socialHandleFromProfileUrl(platform, profileUrl);
}
