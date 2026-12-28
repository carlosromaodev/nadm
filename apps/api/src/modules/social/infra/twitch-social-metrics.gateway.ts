import { SocialMetricsGateway, SocialProviderError, type LookupResult, type LookupStart } from '../application/ports/social-metrics.gateway';
import type { SocialPlatform } from '../domain/social-account';
import { socialHandleFromProfileUrl } from '../domain/social-account';
import { exactCount } from './apify-social-metrics.gateway';

/**
 * Twitch, pelo GQL público que o próprio site usa.
 *
 * `POST https://gql.twitch.tv/gql` com `{ user(login) { followers { totalCount } } }`
 * devolve o inteiro exacto. Medido a partir desta máquina: **526 ms**, contra os
 * 52 segundos de uma recolha por snapshot. Não precisa de chave: o `Client-ID`
 * é o do cliente web da Twitch, publicado no próprio site — é um identificador,
 * não um segredo.
 *
 * É **não oficial**, como a leitura da página pública: a Twitch pode mudá-lo sem
 * avisar. Por isso entra na cadeia como fornecedor rápido e grátis, com outro
 * atrás de si, e nunca como o único.
 *
 * Quem quiser o caminho oficial regista uma aplicação e usa a Helix
 * (`/helix/channels/followers`), que pede `Client-Id` próprio e token — e que
 * não traz vantagem nenhuma de precisão sobre isto.
 */

export interface TwitchOptions {
  /** O do cliente web, por omissão. Um `Client-ID` próprio também serve. */
  clientId?: string;
  /** A mesma janela curta dos outros fornecedores gratuitos. */
  timeoutMs?: number;
}

const CLIENTE_WEB = 'kimne78kx3ncx6brgo4mv6wki5h1ko';

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function extractTwitchFollowers(payload: unknown): LookupResult {
  const dados = record(record(payload)?.data);
  if (!dados) return { status: 'FAILED', errorCode: 'INVALID_RESPONSE' };
  // `user: null` é a resposta certa para um canal que não existe.
  if (dados.user === null) return { status: 'FAILED', errorCode: 'PROFILE_UNAVAILABLE' };

  const seguidores = record(record(dados.user)?.followers);
  if (!seguidores) return { status: 'FAILED', errorCode: 'INVALID_RESPONSE' };

  const conta = exactCount(seguidores.totalCount);
  return conta === null ? { status: 'FAILED', errorCode: 'COUNT_UNAVAILABLE' } : { status: 'READY', followers: conta };
}

export class TwitchSocialMetricsGateway extends SocialMetricsGateway {
  readonly key = 'twitch';
  readonly mode = 'fast' as const;
  readonly cost = 'free' as const;
  constructor(private readonly options: TwitchOptions = {}, private readonly http: typeof fetch = fetch) { super(); }

  readonly available = true;

  supports(platform: SocialPlatform): boolean { return platform === 'twitch'; }

  async start(platform: SocialPlatform, profileUrl: string): Promise<LookupStart> {
    if (!this.supports(platform)) throw new SocialProviderError('PROVIDER_UNAVAILABLE');
    const handle = socialHandleFromProfileUrl(platform, profileUrl);

    const response = await this.http('https://gql.twitch.tv/gql', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(this.options.timeoutMs ?? 1_800),
      headers: { 'Client-ID': this.options.clientId ?? CLIENTE_WEB, 'Content-Type': 'application/json' },
      // O `login` já passou pela validação do domínio: só letras, números e `_`.
      body: JSON.stringify({ query: `{ user(login: "${handle}") { followers { totalCount } } }` }),
    });
    if (!response.ok) throw new SocialProviderError(
      response.status === 401 || response.status === 403 ? 'PROVIDER_AUTH'
        : response.status === 429 ? 'PROVIDER_RATE_LIMIT' : 'PROVIDER_UNAVAILABLE');

    const result = extractTwitchFollowers(await response.json() as unknown);
    if (result.status !== 'READY') throw new SocialProviderError('PROVIDER_UNAVAILABLE');
    return { followers: result.followers };
  }

  /** Síncrono: não há snapshot a acompanhar. */
  async poll(): Promise<LookupResult> {
    return { status: 'FAILED', errorCode: 'INVALID_SNAPSHOT' };
  }
}
