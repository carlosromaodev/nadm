export const SOCIAL_NETWORKS = [
  { key: 'instagram', label: 'Instagram', maxLength: 31, prefix: '@', placeholder: 'teu.nome', metric: 'seguidores', primary: true },
  { key: 'tiktok', label: 'TikTok', maxLength: 25, prefix: '@', placeholder: 'teu.nome', metric: 'seguidores', primary: true },
  { key: 'facebook', label: 'Facebook', maxLength: 51, prefix: 'facebook.com/', placeholder: 'teu.nome', metric: 'seguidores', primary: true },
  { key: 'youtube', label: 'YouTube', maxLength: 31, prefix: 'youtube.com/@', placeholder: 'teucanal', metric: 'subscritores', primary: false },
  { key: 'x', label: 'X', maxLength: 16, prefix: 'x.com/', placeholder: 'teunome', metric: 'seguidores', primary: false },
  { key: 'linkedin', label: 'LinkedIn', maxLength: 101, prefix: 'linkedin.com/in/', placeholder: 'teu-nome', metric: 'seguidores', primary: false },
  { key: 'twitch', label: 'Twitch', maxLength: 26, prefix: 'twitch.tv/', placeholder: 'teucanal', metric: 'seguidores', primary: false },
  { key: 'threads', label: 'Threads', maxLength: 31, prefix: 'threads.net/@', placeholder: 'teu.nome', metric: 'seguidores', primary: false },
] as const;
export type SocialPlatform = typeof SOCIAL_NETWORKS[number]['key'];
export type SocialNetwork = typeof SOCIAL_NETWORKS[number];
export interface SocialAccount {
  platform: SocialPlatform; handle: string | null; profileUrl: string | null;
  status: 'DISCONNECTED' | 'PENDING' | 'READY' | 'FAILED';
  followers: string | null; collectedAt: string | null; errorCode?: string | null;
}
export interface SocialCapabilities {
  available: boolean;
  supportedPlatforms: SocialPlatform[];
}
export interface SocialAccountsResponse extends Partial<SocialCapabilities> { accounts: SocialAccount[]; }

const LEGACY_SUPPORTED: SocialPlatform[] = ['instagram', 'tiktok', 'facebook'];
/** Compatibilidade com servidores anteriores, que só devolviam `available`. */
export function supportedSocialPlatforms(value: Partial<SocialCapabilities>): SocialPlatform[] {
  return value.supportedPlatforms ?? (value.available ? LEGACY_SUPPORTED : []);
}

export const socialNetwork = (platform: SocialPlatform) => SOCIAL_NETWORKS.find(network => network.key === platform)!;
export const supportsFollowerCount = (platform: SocialPlatform, supported: readonly SocialPlatform[]) => supported.includes(platform);

export function validSocialHandle(platform: SocialPlatform, input: string): boolean {
  const handle = input.trim().replace(/^@/, '').toLowerCase();
  const pattern = platform === 'facebook' ? /^[a-z0-9.]{1,50}$/
    : platform === 'tiktok' ? /^[a-z0-9_][a-z0-9_.]{0,23}$/
    : platform === 'youtube' ? /^[a-z0-9][a-z0-9_.-]{2,29}$/
    : platform === 'x' ? /^[a-z0-9_]{1,15}$/
    : platform === 'linkedin' ? /^[a-z0-9](?:[a-z0-9-]{1,98}[a-z0-9])?$/
    : platform === 'twitch' ? /^[a-z0-9_]{4,25}$/
    : /^[a-z0-9_][a-z0-9_.]{0,29}$/;
  return pattern.test(handle) && !handle.endsWith('.') && !handle.includes('..') &&
    !['groups', 'pages', 'watch', 'reels', 'events', 'marketplace', 'settings', 'login', 'explore', 'accounts', 'home', 'search'].includes(handle);
}
export function totalFollowers(accounts: SocialAccount[]): bigint | null {
  const counted = accounts.filter(account => account.status !== 'DISCONNECTED' && account.followers !== null);
  return counted.length ? counted.reduce((total, account) => total + BigInt(account.followers!), 0n) : null;
}
export const formatFollowers = (count: string | bigint) => BigInt(count).toLocaleString('pt-AO');
export const socialErrorMessage = (code?: string | null) => ({
  NOT_CONFIGURED: 'A consulta desta rede ainda não está configurada no servidor. Podes continuar sem consultar.',
  PROVIDER_AUTH: 'A credencial do fornecedor foi recusada. A configuração precisa de ser revista no servidor.',
  PROVIDER_RATE_LIMIT: 'O fornecedor atingiu o limite de consultas. O acompanhamento tenta novamente sem iniciar outra consulta.',
  INVALID_SNAPSHOT: 'O resultado da consulta já não está disponível no fornecedor.',
  PROVIDER_UNAVAILABLE: 'O fornecedor está indisponível. Tenta acompanhar a consulta mais tarde.',
  LOOKUP_TIMEOUT: 'A consulta demorou demasiado. Podes pedir outra agora.',
  PROFILE_MISMATCH: 'O resultado não corresponde ao @ indicado.',
  COUNT_UNAVAILABLE: 'Esta conta não disponibilizou uma contagem pública de seguidores.',
  PROFILE_UNAVAILABLE: 'Conta não encontrada, privada ou indisponível para consulta.',
}[code ?? ''] ?? 'Não foi possível obter os seguidores desta conta.');
