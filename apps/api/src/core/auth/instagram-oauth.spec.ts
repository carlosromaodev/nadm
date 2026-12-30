import { describe, expect, it, vi } from 'vitest';
import { BASIC_SCOPE, authorizationUrl, cookieValue, decryptToken, encryptToken, exchangeInstagram, nonce, safeReturn, type InstagramConfig } from './instagram-oauth';
import { validateEnv } from '../config/env';
const cfg:InstagramConfig={appId:'123456789',appSecret:'fake-test-secret-not-real',redirectUri:'https://nadm.example.test/api/auth/instagram/callback',graphVersion:'v27.0',scopes:[BASIC_SCOPE],encryptionKey:'ab'.repeat(32)};
const json=(data:unknown)=>new Response(JSON.stringify(data),{status:200,headers:{'content-type':'application/json'}});
function provider(scope:unknown=[BASIC_SCOPE], profile:Record<string,unknown>={id:'12345678901234567',user_id:'98765432101234567',username:'creator.test',name:'Creator Test',account_type:'MEDIA_CREATOR'}) {
  return vi.fn<typeof fetch>().mockResolvedValueOnce(json({data:[{user_id:'12345678901234567',access_token:'short-test-token',permissions:scope}]}))
    .mockResolvedValueOnce(json({access_token:'long-test-token',expires_in:60*86400}))
    .mockResolvedValueOnce(json(profile));
}
describe('Instagram OAuth',()=>{
  it('builds exact callback with least privilege, random state and no secret',()=>{
    const state=nonce(), url=new URL(authorizationUrl(cfg,state));
    expect(url.origin+url.pathname).toBe('https://www.instagram.com/oauth/authorize');
    expect(url.searchParams.get('redirect_uri')).toBe(cfg.redirectUri);
    expect(url.searchParams.get('scope')).toBe(BASIC_SCOPE);
    expect(url.searchParams.get('state')).toBe(state);
    expect(url.href).not.toContain(cfg.appSecret);
    expect(nonce()).not.toBe(state);
  });
  it('rejects external redirects, encoded slashes and ambiguous cookies',()=>{
    for(const value of ['//evil.example','https://evil.example','/\\evil.example','/%2f%2fevil.example','/admin','/api/auth/logout','/entrar']) expect(safeReturn(value)).toBe('/inicio');
    expect(safeReturn('/meu?tab=conta')).toBe('/meu?tab=conta');
    const n=nonce(); expect(cookieValue('x='+n,'x')).toBe(n);
    expect(cookieValue('x='+n+'; x='+nonce(),'x')).toBeUndefined();
  });
  it('exchanges code, long token and professional profile on documented endpoints',async()=>{
    const f=provider(), now=new Date('2026-12-30T00:00:00Z');
    const grant=await exchangeInstagram(cfg,'code-1',f,now);
    expect(grant).toMatchObject({subject:'12345678901234567',accountId:'98765432101234567',username:'creator.test',grantedScopes:[BASIC_SCOPE],expiresAt:new Date(now.getTime()+60*86400000)});
    expect(f.mock.calls[0][0]).toBe('https://api.instagram.com/oauth/access_token');
    expect((f.mock.calls[0][1]?.body as URLSearchParams).get('redirect_uri')).toBe(cfg.redirectUri);
    expect(String(f.mock.calls[1][0])).toContain('https://graph.instagram.com/access_token?');
    expect(String(f.mock.calls[2][0])).toContain('https://graph.instagram.com/v27.0/me?');
  });
  it('preserves a raw 17-digit JSON numeric Instagram ID exactly',async()=>{
    const f=provider();
    f.mockReset().mockResolvedValueOnce(new Response('{"data":[{"user_id":17841400000000001,"access_token":"short-test-token","permissions":["instagram_business_basic"]}]}'))
      .mockResolvedValueOnce(json({access_token:'long-test-token',expires_in:60*86400}))
      .mockResolvedValueOnce(json({id:'17841400000000001',user_id:'98765432101234567',username:'creator.test',account_type:'BUSINESS'}));
    expect((await exchangeInstagram(cfg,'code-1',f)).subject).toBe('17841400000000001');
  });
  it('categorizes HTTP provider errors without returning response content',async()=>{
    const f=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('secret-not-for-logs',{status:400}));
    await expect(exchangeInstagram(cfg,'code-1',f)).rejects.toMatchObject({stage:'short-token',status:400,message:'Não foi possível concluir a autorização Instagram.'});
  });
  it('fails closed on revoked scope or mismatched provider identity',async()=>{
    await expect(exchangeInstagram(cfg,'code-1',provider([]))).rejects.toThrow('acesso básico');
    await expect(exchangeInstagram(cfg,'code-1',provider([BASIC_SCOPE],{id:'42',user_id:'43',username:'another'}))).rejects.toThrow('divergente');
  });
  it('authenticates ciphertext to the Instagram subject',()=>{
    const encrypted=encryptToken('long-test-token','123',cfg.encryptionKey);
    expect(encrypted).not.toContain('long-test-token');
    expect(encryptToken('long-test-token','123',cfg.encryptionKey)).not.toBe(encrypted);
    expect(decryptToken(encrypted,'123',cfg.encryptionKey)).toBe('long-test-token');
    expect(()=>decryptToken(encrypted,'456',cfg.encryptionKey)).toThrow();
  });
  it('blocks real mode without credentials and production before review',()=>{
    expect(()=>validateEnv({DATABASE_URL:'test',AUTH_ADAPTER:'real'})).toThrow('Configura Instagram');
    expect(()=>validateEnv({DATABASE_URL:'test',AUTH_ADAPTER:'real',NODE_ENV:'production'})).toThrow('produção continua bloqueada');
  });
});
