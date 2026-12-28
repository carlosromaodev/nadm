import { BusinessRuleError } from '@/core/errors/domain-error';

export const SOCIAL_PLATFORMS = [
  'instagram', 'tiktok', 'facebook', 'youtube', 'x', 'linkedin', 'twitch', 'threads',
] as const;
export type SocialPlatform = typeof SOCIAL_PLATFORMS[number];
export type SocialStatus = 'DISCONNECTED' | 'PENDING' | 'READY' | 'FAILED';
export interface SocialAccount {
  id: string; profileId: string | null; userId?: string; platform: SocialPlatform;
  handle: string | null; profileUrl: string | null; status: SocialStatus;
  followers: bigint | null; collectedAt: Date | null; requestedAt: Date | null;
  polledAt: Date | null; requestId: string | null; snapshotId: string | null;
  errorCode: string | null;
}

export interface SocialPlatformDefinition {
  label: string;
  metricLabel: 'seguidores' | 'subscritores';
  /** A API oficial do YouTube arredonda para três algarismos significativos. */
  metricPrecision: 'exact' | 'rounded';
  maxHandleLength: number;
  pattern: RegExp;
  reserved: readonly string[];
  profileUrl(handle: string): string;
  handleFromUrl(url: URL): string;
}

const COMMON_RESERVED = [
  'about', 'accounts', 'admin', 'api', 'events', 'explore', 'groups', 'help',
  'home', 'login', 'marketplace', 'pages', 'reels', 'search', 'settings', 'watch',
] as const;
const firstPathSegment = (url: URL) => url.pathname.split('/').filter(Boolean)[0] ?? '';
const atPathSegment = (url: URL) => firstPathSegment(url).replace(/^@/, '');

/**
 * Contrato único das redes no backend. Adicionar uma plataforma ao union sem
 * definir validação, URL e semântica da métrica deixa de compilar.
 *
 * Mantemos identificadores ASCII porque são enviados a vários fornecedores e
 * precisam de ter uma representação canónica idêntica. Isto é deliberadamente
 * mais restrito do que os handles Unicode que o YouTube também aceita.
 */
export const SOCIAL_PLATFORM_REGISTRY: Record<SocialPlatform, SocialPlatformDefinition> = {
  instagram: {
    label: 'Instagram', metricLabel: 'seguidores', metricPrecision: 'exact', maxHandleLength: 30,
    pattern: /^[a-z0-9_][a-z0-9_.]{0,29}$/,
    reserved: COMMON_RESERVED,
    profileUrl: handle => `https://www.instagram.com/${handle}/`,
    handleFromUrl: firstPathSegment,
  },
  tiktok: {
    label: 'TikTok', metricLabel: 'seguidores', metricPrecision: 'exact', maxHandleLength: 24,
    pattern: /^[a-z0-9_][a-z0-9_.]{0,23}$/,
    reserved: COMMON_RESERVED,
    profileUrl: handle => `https://www.tiktok.com/@${handle}`,
    handleFromUrl: atPathSegment,
  },
  facebook: {
    label: 'Facebook', metricLabel: 'seguidores', metricPrecision: 'exact', maxHandleLength: 50,
    // Pages antigas e verificadas podem ter aliases curtos (`nasa`, `cnn`),
    // apesar do mínimo imposto hoje ao criar usernames novos.
    pattern: /^[a-z0-9.]{1,50}$/,
    reserved: COMMON_RESERVED,
    profileUrl: handle => `https://www.facebook.com/${handle}/`,
    handleFromUrl: firstPathSegment,
  },
  youtube: {
    label: 'YouTube', metricLabel: 'subscritores', metricPrecision: 'rounded', maxHandleLength: 30,
    pattern: /^[a-z0-9_][a-z0-9_.-]{2,29}$/,
    reserved: [...COMMON_RESERVED, 'channel', 'c', 'feed', 'playlist', 'results', 'shorts'],
    profileUrl: handle => `https://www.youtube.com/@${handle}`,
    handleFromUrl: atPathSegment,
  },
  x: {
    label: 'X', metricLabel: 'seguidores', metricPrecision: 'exact', maxHandleLength: 15,
    pattern: /^[a-z0-9_]{1,15}$/,
    reserved: [...COMMON_RESERVED, 'compose', 'i', 'intent', 'messages', 'notifications'],
    profileUrl: handle => `https://x.com/${handle}`,
    handleFromUrl: firstPathSegment,
  },
  linkedin: {
    label: 'LinkedIn', metricLabel: 'seguidores', metricPrecision: 'exact', maxHandleLength: 50,
    pattern: /^[a-z0-9][a-z0-9-]{2,49}$/,
    reserved: [...COMMON_RESERVED, 'company', 'in', 'jobs', 'learning', 'school'],
    // Este identificador representa um perfil pessoal. Páginas de empresa
    // precisam de guardar também o tipo da entidade antes de usar /company/.
    profileUrl: handle => `https://www.linkedin.com/in/${handle}/`,
    handleFromUrl: url => url.pathname.split('/').filter(Boolean)[1] ?? '',
  },
  twitch: {
    label: 'Twitch', metricLabel: 'seguidores', metricPrecision: 'exact', maxHandleLength: 25,
    pattern: /^[a-z0-9_]{3,25}$/,
    reserved: [...COMMON_RESERVED, 'directory', 'downloads', 'jobs', 'p', 'store'],
    profileUrl: handle => `https://www.twitch.tv/${handle}`,
    handleFromUrl: firstPathSegment,
  },
  threads: {
    label: 'Threads', metricLabel: 'seguidores', metricPrecision: 'exact', maxHandleLength: 30,
    pattern: /^[a-z0-9_][a-z0-9_.]{0,29}$/,
    reserved: COMMON_RESERVED,
    profileUrl: handle => `https://www.threads.net/@${handle}`,
    handleFromUrl: atPathSegment,
  },
};
/**
 * A contagem é uma métrica pública e não uma credencial. Durante um dia, uma
 * diferença pequena é preferível a obrigar cada novo registo a aguardar (e pagar)
 * outra recolha de aproximadamente um minuto para o mesmo @.
 */
export const FOLLOWER_COUNT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
// Cinco segundos mantêm as consultas de progresso limitadas sem acrescentar
// quinze segundos depois de o snapshot já estar pronto.
export const POLL_COOLDOWN_MS = 5_000;
// O CLI pago tem 90s. Dois minutos dão margem para fechar/gravar e evitam uma
// conta ficar uma hora inteira em «a consultar» se o processo morrer.
export const LOOKUP_TIMEOUT_MS = 2 * 60 * 1000;
export function normalizeSocialHandle(platform: SocialPlatform, input: string): string {
  const handle = input.trim().replace(/^@/, '').toLowerCase();
  const definition = SOCIAL_PLATFORM_REGISTRY[platform];
  const unsafePunctuation = handle.endsWith('.') || handle.endsWith('-') || handle.includes('..');
  if (!definition.pattern.test(handle) || unsafePunctuation || definition.reserved.includes(handle))
    throw new BusinessRuleError('Indica um @ válido desta rede, sem URL nem espaços.');
  return handle;
}
export function socialProfileUrl(platform: SocialPlatform, handle: string): string {
  const clean = normalizeSocialHandle(platform, handle);
  return SOCIAL_PLATFORM_REGISTRY[platform].profileUrl(clean);
}

export function socialHandleFromProfileUrl(platform: SocialPlatform, profileUrl: string): string {
  const url = new URL(profileUrl);
  const handle = normalizeSocialHandle(platform, SOCIAL_PLATFORM_REGISTRY[platform].handleFromUrl(url));
  if (profileUrl !== socialProfileUrl(platform, handle)) throw new Error('SOCIAL_INVALID_PROFILE_URL');
  return handle;
}
