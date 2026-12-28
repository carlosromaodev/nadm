import { execFile } from 'node:child_process';
import { SocialMetricsGateway, SocialProviderError, type LookupResult, type LookupStart } from '../application/ports/social-metrics.gateway';
import { normalizeSocialHandle, type SocialPlatform } from '../domain/social-account';
import { handleFromUrl } from './apify-social-metrics.gateway';
import { extractFromHtml } from './scrape-social-metrics.gateway';

const CLI_ENTRY = require.resolve('@brightdata/cli/dist/index.js');
const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;

const PROFILE_PIPELINES: Partial<Record<SocialPlatform, string>> = {
  instagram: 'instagram_profiles',
  tiktok: 'tiktok_profiles',
  youtube: 'youtube_profiles',
};

const HTML_PLATFORMS = new Set<SocialPlatform>([
  'instagram', 'tiktok', 'facebook', 'threads', 'x', 'twitch',
]);

export interface BrightDataCliOptions {
  apiKey?: string;
  zone?: string;
  platforms: SocialPlatform[];
  timeoutMs: number;
  cliEntry?: string;
  now?: () => number;
}

export interface BrightDataCliRun {
  stdout: string;
  stderr: string;
}

export type BrightDataCliRunner = (
  executable: string,
  args: string[],
  options: { env: NodeJS.ProcessEnv; timeoutMs: number },
) => Promise<BrightDataCliRun>;

function defaultRunner(
  executable: string,
  args: string[],
  options: { env: NodeJS.ProcessEnv; timeoutMs: number },
): Promise<BrightDataCliRun> {
  return new Promise((resolve, reject) => {
    execFile(executable, args, {
      encoding: 'utf8',
      env: options.env,
      timeout: options.timeoutMs,
      maxBuffer: MAX_OUTPUT_BYTES,
      windowsHide: true,
      killSignal: 'SIGKILL',
    }, (error, stdout, stderr) => {
      if (error) {
        reject(Object.assign(error, { stderr }));
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

/** Nunca converte abreviações nem confunde gostos/conexões com seguidores. */
export function extractCliFollowers(platform: SocialPlatform, payload: unknown, handle: string): LookupResult {
  if (!Array.isArray(payload) || payload.length !== 1) return { status: 'FAILED', errorCode: 'INVALID_RESPONSE' };
  const row = record(payload[0]);
  if (!row || row.error || row.error_code) return { status: 'FAILED', errorCode: 'PROFILE_UNAVAILABLE' };

  const identity = row.account ?? row.account_id ?? row.username ?? row.user_name ?? row.handle ?? row.channel_handle;
  if (typeof identity === 'string') {
    try {
      if (normalizeSocialHandle(platform, identity) !== handle) return { status: 'FAILED', errorCode: 'PROFILE_MISMATCH' };
    } catch { return { status: 'FAILED', errorCode: 'PROFILE_MISMATCH' }; }
  }

  const fields = platform === 'youtube'
    ? ['subscribers', 'subscriber_count', 'subscribers_count', 'subscriberCount']
    : platform === 'tiktok'
      ? ['followers', 'followers_count', 'follower_count', 'followersCount', 'fans']
      : ['followers', 'followers_count', 'follower_count', 'followersCount'];
  const value = fields.map(key => row[key]).find(candidate => candidate !== undefined && candidate !== null);
  const count = typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? BigInt(value)
    : typeof value === 'string' && /^\d{1,16}$/.test(value)
      ? BigInt(value)
      : null;
  return count === null
    ? { status: 'FAILED', errorCode: 'COUNT_UNAVAILABLE' }
    : { status: 'READY', followers: count };
}

function classifyCliError(cause: unknown): SocialProviderError {
  const error = cause as { message?: unknown; stderr?: unknown } | null;
  const detail = `${typeof error?.message === 'string' ? error.message : ''}\n${typeof error?.stderr === 'string' ? error.stderr : ''}`.toLowerCase();
  if (/invalid api key|unauthori[sz]ed|forbidden|access denied|authentication/.test(detail)) {
    return new SocialProviderError('PROVIDER_AUTH');
  }
  if (/rate limit|too many requests|quota|budget|insufficient credit/.test(detail)) {
    return new SocialProviderError('PROVIDER_RATE_LIMIT');
  }
  return new SocialProviderError('PROVIDER_UNAVAILABLE');
}

/**
 * Fallback pago executado pelo CLI oficial da Bright Data.
 *
 * O token só entra no ambiente isolado do filho. Não vai nos argumentos, no
 * snapshot, no log ou na resposta HTTP. `execFile` não abre shell, portanto o
 * URL validado não pode transformar-se num segundo comando.
 */
export class BrightDataCliSocialMetricsGateway extends SocialMetricsGateway {
  readonly key = 'brightdata-cli';
  readonly mode = 'fast' as const;
  readonly cost = 'paid' as const;

  constructor(
    private readonly options: BrightDataCliOptions,
    private readonly run: BrightDataCliRunner = defaultRunner,
  ) { super(); }

  get available(): boolean {
    return !!this.options.apiKey && this.options.platforms.some(platform => this.canRun(platform));
  }

  supports(platform: SocialPlatform): boolean {
    return !!this.options.apiKey && this.options.platforms.includes(platform) && this.canRun(platform);
  }

  private canRun(platform: SocialPlatform): boolean {
    return !!PROFILE_PIPELINES[platform] || (!!this.options.zone && HTML_PLATFORMS.has(platform));
  }

  private environment(timeoutMs: number): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = {
      BRIGHTDATA_API_KEY: this.options.apiKey,
      BRIGHTDATA_POLLING_TIMEOUT: String(Math.max(1, Math.ceil(timeoutMs / 1000))),
      NO_COLOR: '1',
    };
    if (this.options.zone) env.BRIGHTDATA_UNLOCKER_ZONE = this.options.zone;
    // Preserva apenas configuração de transporte/TLS necessária em servidores
    // corporativos. Nenhum outro segredo do processo é herdado pelo CLI.
    for (const key of ['HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', 'SSL_CERT_DIR']) {
      if (process.env[key]) env[key] = process.env[key];
    }
    return env;
  }

  private async command(args: string[], timeoutMs: number): Promise<string> {
    try {
      const result = await this.run(
        process.execPath,
        [this.options.cliEntry ?? CLI_ENTRY, ...args],
        { env: this.environment(timeoutMs), timeoutMs: timeoutMs + 1_000 },
      );
      return result.stdout;
    } catch (cause) {
      throw classifyCliError(cause);
    }
  }

  async start(platform: SocialPlatform, profileUrl: string): Promise<LookupStart> {
    if (!this.supports(platform)) throw new SocialProviderError('PROVIDER_UNAVAILABLE');
    const handle = handleFromUrl(platform, profileUrl);
    // Um só orçamento para `scrape` + `pipelines`; o segundo comando não ganha
    // outros 90s só porque o primeiro não encontrou a contagem.
    const now = this.options.now ?? Date.now;
    const deadline = now() + this.options.timeoutMs;
    const remaining = () => Math.max(0, deadline - now());

    // Primeiro o Unlocker: costuma responder em segundos. Se a página não
    // publicar um inteiro exacto, só então se paga a recolha estruturada.
    if (this.options.zone && HTML_PLATFORMS.has(platform)) {
      try {
        const html = await this.command(['scrape', profileUrl, '--format', 'html', '--zone', this.options.zone], remaining());
        const extracted = extractFromHtml(platform, html);
        if (extracted.status === 'READY') return { followers: extracted.followers };
      } catch (cause) {
        if (cause instanceof SocialProviderError && cause.code !== 'PROVIDER_UNAVAILABLE') throw cause;
      }
    }

    const pipeline = PROFILE_PIPELINES[platform];
    if (!pipeline) throw new SocialProviderError('PROVIDER_UNAVAILABLE');
    const left = remaining();
    if (left <= 0) throw new SocialProviderError('PROVIDER_UNAVAILABLE');
    const seconds = String(Math.max(1, Math.ceil(left / 1000)));
    const output = await this.command([
      'pipelines', pipeline, profileUrl, '--format', 'json', '--json', '--timeout', seconds,
    ], left);
    let payload: unknown;
    try { payload = JSON.parse(output); }
    catch { throw new SocialProviderError('PROVIDER_UNAVAILABLE'); }
    const extracted = extractCliFollowers(platform, payload, handle);
    if (extracted.status !== 'READY') throw new SocialProviderError('PROVIDER_UNAVAILABLE');
    return { followers: extracted.followers };
  }

  /** O CLI espera pelo resultado; não deixa snapshots sob responsabilidade da API. */
  async poll(): Promise<LookupResult> {
    return { status: 'FAILED', errorCode: 'INVALID_SNAPSHOT' };
  }
}
