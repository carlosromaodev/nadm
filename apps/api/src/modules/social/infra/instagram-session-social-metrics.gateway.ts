import { SocialMetricsGateway, SocialProviderError, type LookupResult, type LookupStart } from '../application/ports/social-metrics.gateway';
import { normalizeSocialHandle, socialHandleFromProfileUrl, type SocialPlatform } from '../domain/social-account';
import { exactCount } from './apify-social-metrics.gateway';

/**
 * Consulta mínima ao endpoint que o cliente web do Instagram usa para abrir um
 * perfil. Não recebe palavra-passe, não faz login e não guarda a resposta: o
 * operador fornece apenas um `sessionid` já existente de uma conta dedicada.
 *
 * É deliberadamente um adaptador pequeno, em vez de incorporar toda uma
 * biblioteca de automação. A referência de protocolo é o fluxo
 * `user_info_by_username_gql` do instagrapi; aqui só precisamos do username e do
 * inteiro de seguidores.
 */

export interface InstagramSessionOptions {
  sessionId?: string;
  timeoutMs?: number;
  /** Evita repetir uma sessão expirada em cada pedido enquanto o fallback serve. */
  authCooldownMs?: number;
  /** Usado quando o Instagram não envia `Retry-After`. */
  rateLimitCooldownMs?: number;
  /** Relógio injectável para tornar a protecção determinística nos testes. */
  now?: () => number;
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

/** Extrai apenas uma conta identificada e uma contagem inteira exacta. */
export function extractInstagramSessionFollowers(payload: unknown, expectedHandle: string): LookupResult {
  const root = record(payload);
  const data = record(root?.data);
  const user = record(data?.user);
  if (!user) {
    const message = typeof root?.message === 'string' ? root.message : '';
    return { status: 'FAILED', errorCode: /not found|does not exist/i.test(message) ? 'PROFILE_UNAVAILABLE' : 'INVALID_RESPONSE' };
  }

  const identity = user.username;
  if (typeof identity !== 'string') return { status: 'FAILED', errorCode: 'INVALID_RESPONSE' };
  try {
    if (normalizeSocialHandle('instagram', identity) !== expectedHandle)
      return { status: 'FAILED', errorCode: 'PROFILE_MISMATCH' };
  } catch {
    return { status: 'FAILED', errorCode: 'PROFILE_MISMATCH' };
  }

  const count = [user.follower_count, record(user.edge_followed_by)?.count]
    .map(exactCount).find(value => value !== null) ?? null;
  return count === null
    ? { status: 'FAILED', errorCode: 'COUNT_UNAVAILABLE' }
    : { status: 'READY', followers: count };
}

export class InstagramSessionSocialMetricsGateway extends SocialMetricsGateway {
  readonly key = 'instagram-session';
  readonly mode = 'fast' as const;
  /** Sem custo por pedido; a conta/proxy continuam a ser custo operacional. */
  readonly cost = 'free' as const;
  private blockedUntil = 0;
  private blockedCode: 'PROVIDER_AUTH' | 'PROVIDER_RATE_LIMIT' | null = null;

  constructor(private readonly options: InstagramSessionOptions, private readonly http: typeof fetch = fetch) {
    super();
  }

  get available(): boolean { return !!this.options.sessionId; }

  supports(platform: SocialPlatform): boolean {
    return this.available && platform === 'instagram';
  }

  private now(): number { return (this.options.now ?? Date.now)(); }

  private openCircuit(code: 'PROVIDER_AUTH' | 'PROVIDER_RATE_LIMIT', response: Response): void {
    const now = this.now();
    let cooldown = code === 'PROVIDER_AUTH'
      ? this.options.authCooldownMs ?? 5 * 60_000
      : this.options.rateLimitCooldownMs ?? 60_000;
    const retryAfter = response.headers.get('retry-after');
    if (code === 'PROVIDER_RATE_LIMIT' && retryAfter) {
      const seconds = /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1_000 : Date.parse(retryAfter) - now;
      if (Number.isFinite(seconds) && seconds > 0) cooldown = Math.min(seconds, 60 * 60_000);
    }
    this.blockedUntil = now + Math.max(1_000, cooldown);
    this.blockedCode = code;
  }

  async start(platform: SocialPlatform, profileUrl: string): Promise<LookupStart> {
    if (!this.supports(platform)) throw new SocialProviderError('PROVIDER_UNAVAILABLE');
    if (this.blockedCode && this.now() < this.blockedUntil) throw new SocialProviderError(this.blockedCode);
    const handle = socialHandleFromProfileUrl('instagram', profileUrl);
    const endpoint = `https://www.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(handle)}`;
    const response = await this.http(endpoint, {
      redirect: 'error',
      signal: AbortSignal.timeout(this.options.timeoutMs ?? 5_000),
      headers: {
        Accept: '*/*',
        'Accept-Language': 'en-US,en;q=0.9',
        Cookie: `sessionid=${this.options.sessionId}`,
        Priority: 'u=1, i',
        Referer: 'https://www.instagram.com/',
        'Sec-CH-Prefers-Color-Scheme': 'dark',
        'Sec-CH-UA-Mobile': '?0',
        'Sec-CH-UA-Model': '""',
        'Sec-CH-UA-Platform': '"Linux"',
        'Sec-Fetch-Dest': 'empty',
        'Sec-Fetch-Mode': 'cors',
        'Sec-Fetch-Site': 'same-origin',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'X-ASBD-ID': '129477',
        'X-IG-App-ID': '936619743392459',
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    if (!response.ok) {
      const code = response.status === 401 || response.status === 403
        ? 'PROVIDER_AUTH'
        : response.status === 429 ? 'PROVIDER_RATE_LIMIT' : 'PROVIDER_UNAVAILABLE';
      if (code === 'PROVIDER_AUTH' || code === 'PROVIDER_RATE_LIMIT') this.openCircuit(code, response);
      throw new SocialProviderError(code);
    }

    let payload: unknown;
    try { payload = await response.json() as unknown; }
    catch { throw new SocialProviderError('PROVIDER_UNAVAILABLE'); }
    const result = extractInstagramSessionFollowers(payload, handle);
    if (result.status !== 'READY') throw new SocialProviderError('PROVIDER_UNAVAILABLE');
    this.blockedUntil = 0;
    this.blockedCode = null;
    return { followers: result.followers };
  }

  async poll(): Promise<LookupResult> {
    return { status: 'FAILED', errorCode: 'INVALID_SNAPSHOT' };
  }
}
