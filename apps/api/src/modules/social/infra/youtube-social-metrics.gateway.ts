import { SocialMetricsGateway, SocialProviderError, type LookupResult, type LookupStart } from '../application/ports/social-metrics.gateway';
import type { SocialPlatform } from '../domain/social-account';
import { socialHandleFromProfileUrl } from '../domain/social-account';
import { exactCount } from './apify-social-metrics.gateway';

/**
 * YouTube, pela API oficial — o único fornecedor aqui que não é leitura pública.
 *
 * `GET /youtube/v3/channels?part=statistics&forHandle=@nome&key=…` devolve
 * `statistics.subscriberCount`. É rápido, é grátis dentro da quota diária, e é a
 * **única** forma de ter um inteiro do YouTube: a página pública mostra «48,2 mil
 * subscritores» e mais nada.
 *
 * O que o YouTube devolve é um inteiro, mas **arredondado a três algarismos
 * significativos** desde 2019 — 48 200 e não 48 237. Isso está declarado no
 * registo das redes (`metricPrecision: 'rounded'`) e é o que a interface diz a
 * quem lê. Não é uma aproximação nossa: é a precisão que a fonte publica.
 *
 * Um canal que esconda os subscritores (`hiddenSubscriberCount`) não tem
 * contagem, e isso é `COUNT_UNAVAILABLE` — não zero.
 */

export interface YouTubeOptions {
  apiKey: string;
  /** A mesma janela curta dos outros fornecedores gratuitos. */
  timeoutMs?: number;
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function extractYouTubeSubscribers(payload: unknown): LookupResult {
  const items = record(payload)?.items;
  if (!Array.isArray(items)) return { status: 'FAILED', errorCode: 'INVALID_RESPONSE' };
  // Sem itens, o canal não existe com aquele `@` — não é falha do fornecedor.
  if (items.length === 0) return { status: 'FAILED', errorCode: 'PROFILE_UNAVAILABLE' };

  const statistics = record(record(items[0])?.statistics);
  if (!statistics) return { status: 'FAILED', errorCode: 'INVALID_RESPONSE' };
  if (statistics.hiddenSubscriberCount === true) return { status: 'FAILED', errorCode: 'COUNT_UNAVAILABLE' };

  const count = exactCount(statistics.subscriberCount);
  return count === null ? { status: 'FAILED', errorCode: 'COUNT_UNAVAILABLE' } : { status: 'READY', followers: count };
}

export class YouTubeSocialMetricsGateway extends SocialMetricsGateway {
  readonly key = 'youtube';
  readonly mode = 'fast' as const;
  /** Grátis dentro da quota: uma consulta de estatísticas custa uma unidade. */
  readonly cost = 'free' as const;
  constructor(private readonly options: YouTubeOptions, private readonly http: typeof fetch = fetch) { super(); }

  get available(): boolean { return !!this.options.apiKey; }

  supports(platform: SocialPlatform): boolean { return this.available && platform === 'youtube'; }

  async start(platform: SocialPlatform, profileUrl: string): Promise<LookupStart> {
    if (!this.supports(platform)) throw new SocialProviderError('PROVIDER_UNAVAILABLE');
    const handle = socialHandleFromProfileUrl(platform, profileUrl);

    const query = new URLSearchParams({ part: 'statistics', forHandle: `@${handle}`, key: this.options.apiKey });
    const response = await this.http(`https://www.googleapis.com/youtube/v3/channels?${query}`, {
      redirect: 'error', signal: AbortSignal.timeout(this.options.timeoutMs ?? 1_800),
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new SocialProviderError(
      response.status === 401 || response.status === 403 ? 'PROVIDER_AUTH'
        : response.status === 429 ? 'PROVIDER_RATE_LIMIT' : 'PROVIDER_UNAVAILABLE');

    const result = extractYouTubeSubscribers(await response.json() as unknown);
    // Um síncrono sem contagem falha, para a cadeia poder seguir para outro.
    if (result.status !== 'READY') throw new SocialProviderError('PROVIDER_UNAVAILABLE');
    return { followers: result.followers };
  }

  /** Síncrono: não há snapshot a acompanhar. */
  async poll(): Promise<LookupResult> {
    return { status: 'FAILED', errorCode: 'INVALID_SNAPSHOT' };
  }
}
