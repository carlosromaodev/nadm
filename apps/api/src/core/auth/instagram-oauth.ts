import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export const BASIC_SCOPE = 'instagram_business_basic';
export const SCOPES = [BASIC_SCOPE, 'instagram_business_content_publish', 'instagram_business_manage_comments', 'instagram_business_manage_messages', 'instagram_business_manage_insights'] as const;
export const OAUTH_COOKIE = '__Host-nadm_oauth';
export const SESSION_COOKIE = '__Host-nadm_session';
export const ATTEMPT_MS = 10 * 60 * 1000;
export const SESSION_MS = 12 * 60 * 60 * 1000;

export type InstagramConfig = {
  appId: string; appSecret: string; redirectUri: string; graphVersion: string; scopes: string[]; encryptionKey: string;
};
export type InstagramGrant = {
  subject: string; accountId: string; username: string; displayName: string;
  grantedScopes: string[]; accessToken: string; expiresAt: Date;
};
export const nonce = () => randomBytes(32).toString('base64url');
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export const validNonce = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);

export function safeReturn(value: unknown): string {
  if (typeof value !== 'string' || value.length > 500 || !value.startsWith('/') || value.startsWith('//') || /[\\\x00-\x20\x7f]/.test(value)) return '/inicio';
  try {
    const url = new URL(value, 'https://nadm.invalid');
    if (url.origin !== 'https://nadm.invalid' || /^\/(api|admin|entrar|criar-perfil)(?:\/|$)/.test(url.pathname) || /%2f|%5c|%0a|%0d/i.test(url.pathname)) return '/inicio';
    return url.pathname + url.search + url.hash;
  } catch { return '/inicio'; }
}

export function cookieValue(header: string | undefined, name: string): string | undefined {
  const values = (header ?? '').split(';').map(v => v.trim()).filter(v => v.startsWith(name + '='));
  if (values.length !== 1) return undefined;
  const value = values[0].slice(name.length+1);
  return validNonce(value) ? value : undefined;
}

export function authorizationUrl(cfg: InstagramConfig, state: string): string {
  if (!validNonce(state) || !cfg.scopes.includes(BASIC_SCOPE) || cfg.scopes.some(scope => !SCOPES.includes(scope as (typeof SCOPES)[number]))) throw new Error('Configuração Instagram inválida');
  const url = new URL('https://www.instagram.com/oauth/authorize');
  url.search = new URLSearchParams({client_id: cfg.appId, redirect_uri: cfg.redirectUri, response_type:'code', scope:cfg.scopes.join(','), enable_fb_login:'false', state}).toString();
  return url.toString();
}

function record(input: unknown): Record<string,unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Resposta Instagram inválida');
  return input as Record<string,unknown>;
}
function item(input: unknown): Record<string,unknown> {
  const outer = record(input);
  if (Array.isArray(outer.data)) {
    if (outer.data.length !== 1) throw new Error('Resposta Instagram inválida');
    return record(outer.data[0]);
  }
  return outer;
}
function safeId(input: unknown): string {
  if (typeof input === 'number' && Number.isSafeInteger(input) && input > 0) return String(input);
  if (typeof input === 'string' && /^\d{1,32}$/.test(input)) return input;
  throw new Error('Identificador Instagram inválido');
}
function token(input: unknown): string {
  if (typeof input !== 'string' || input.length < 5 || input.length > 4096 || /\s/.test(input)) throw new Error('Token Instagram inválido');
  return input;
}
type ProviderStage = 'short-token' | 'long-token' | 'profile';
export class InstagramProviderError extends Error {
  constructor(readonly stage: ProviderStage, readonly status?: number) { super('Não foi possível concluir a autorização Instagram.'); }
}
// Meta may encode a 17-digit ID as a JSON number. Restore the exact decimal
// representation before the JS number can round it; never use a rounded ID.
function parseProviderJson(text: string): unknown {
  return JSON.parse(text, (key, value, context?:{source?:string}) => {
    if ((key === 'id' || key === 'user_id') && typeof value === 'number' && /^\d{1,32}$/.test(context?.source ?? '')) return context!.source;
    return value;
  });
}
async function responseJson(stage: ProviderStage, fetcher: typeof fetch, url: URL|string, init?: RequestInit): Promise<Record<string,unknown>> {
  try {
    const response = await fetcher(url, {...init, redirect:'error', signal: AbortSignal.timeout(10000)});
    if (!response.ok) throw new InstagramProviderError(stage,response.status);
    return item(parseProviderJson(await response.text()));
  } catch (error) { if(error instanceof InstagramProviderError) throw error; throw new InstagramProviderError(stage); }
}

/** Only documented Meta endpoints, server-side, never exposes code/token/secret. */
export async function exchangeInstagram(cfg: InstagramConfig, code: string, fetcher: typeof fetch = fetch, now = new Date()): Promise<InstagramGrant> {
  if (typeof code !== 'string' || !/^[A-Za-z0-9._~-]{1,2048}$/.test(code)) throw new Error('Código Instagram inválido');
  const form = new URLSearchParams({client_id:cfg.appId,client_secret:cfg.appSecret,grant_type:'authorization_code',redirect_uri:cfg.redirectUri,code});
  const short = await responseJson('short-token',fetcher,'https://api.instagram.com/oauth/access_token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:form});
  const subject = safeId(short.user_id);
  const granted = (Array.isArray(short.permissions) ? short.permissions : typeof short.permissions === 'string' ? short.permissions.split(',') : [])
    .filter((scope):scope is string=>typeof scope==='string').map(scope=>scope.trim());
  const grantedScopes = [...new Set(granted)].filter(scope=>cfg.scopes.includes(scope));
  if (!grantedScopes.includes(BASIC_SCOPE)) throw new Error('O Instagram não concedeu acesso básico.');
  const long = new URL('https://graph.instagram.com/access_token');
  long.search = new URLSearchParams({grant_type:'ig_exchange_token',client_secret:cfg.appSecret,access_token:token(short.access_token)}).toString();
  const extended = await responseJson('long-token',fetcher,long);
  const accessToken = token(extended.access_token);
  if (typeof extended.expires_in !== 'number' || !Number.isSafeInteger(extended.expires_in) || extended.expires_in <= 0 || extended.expires_in > 61*86400) throw new Error('Expiração Instagram inválida');
  const profileUrl = new URL('https://graph.instagram.com/'+cfg.graphVersion+'/me');
  profileUrl.searchParams.set('fields','id,user_id,username,name,account_type');
  profileUrl.searchParams.set('access_token',accessToken);
  const profile = await responseJson('profile',fetcher,profileUrl);
  if (profile.id !== undefined && safeId(profile.id) !== subject) throw new Error('Identidade Instagram divergente');
  const accountId = safeId(profile.user_id ?? profile.id);
  const username = typeof profile.username === 'string' && /^[A-Za-z0-9._]{1,30}$/.test(profile.username) ? profile.username : '';
  if (!username) throw new Error('Perfil Instagram inválido');
  if (typeof profile.account_type === 'string' && !['BUSINESS','MEDIA_CREATOR'].includes(profile.account_type.toUpperCase())) throw new Error('A conta deve ser profissional.');
  const displayName = (typeof profile.name === 'string' ? profile.name.replace(/[\x00-\x1f\x7f]/g,'').trim().slice(0,80) : '') || username;
  return {subject,accountId,username,displayName,grantedScopes,accessToken,expiresAt:new Date(now.getTime()+extended.expires_in*1000)};
}

/** AES-256-GCM with random IV and AAD bound to the immutable Instagram subject. */
export function encryptToken(secret: string, subject: string, keyHex: string): string {
  const key = Buffer.from(keyHex,'hex');
  if (key.length!==32) throw new Error('Chave de cifra inválida');
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(Buffer.from('nadm:instagram:'+subject));
  const encrypted = Buffer.concat([cipher.update(secret,'utf8'),cipher.final()]);
  return ['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),encrypted.toString('base64url')].join('.');
}

export function decryptToken(envelope: string, subject: string, keyHex: string): string {
  const [version,iv,tag,ciphertext,...rest]=envelope.split('.');
  if (version!=='v1'||!iv||!tag||!ciphertext||rest.length) throw new Error('Envelope inválido');
  const decipher=createDecipheriv('aes-256-gcm',Buffer.from(keyHex,'hex'),Buffer.from(iv,'base64url'));
  decipher.setAAD(Buffer.from('nadm:instagram:'+subject));
  decipher.setAuthTag(Buffer.from(tag,'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext,'base64url')),decipher.final()]).toString('utf8');
}
