import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { TestApp } from './helpers/test-app';
import { BASIC_SCOPE, SESSION_COOKIE, OAUTH_COOKIE, decryptToken } from '@/core/auth/instagram-oauth';
const origin='https://nadm.example.test', key='ab'.repeat(32);
const json=(data:unknown)=>new Response(JSON.stringify(data),{status:200});
const sessionCookie=(headers:Record<string,unknown>,name:string)=>{
  const list=headers['set-cookie'] as string[];
  const cookie=list.find(v=>v.startsWith(name+'=')&&!v.startsWith(name+'=;'));
  expect(cookie).toContain('HttpOnly'); expect(cookie).toContain('Secure'); expect(cookie).toContain('SameSite=Lax');
  return cookie!.split(';')[0];
};
describe('Instagram real adapter · Postgres',()=>{
  let h:TestApp;
  let resetDatabase: ()=>Promise<void>;
  beforeAll(async()=>{
    vi.stubEnv('AUTH_ADAPTER','real');vi.stubEnv('INSTAGRAM_APP_ID','123456789');
    vi.stubEnv('INSTAGRAM_APP_SECRET','a-fake-secret-for-local-test-only');
    vi.stubEnv('INSTAGRAM_REDIRECT_URI',origin+'/api/auth/instagram/callback');
    vi.stubEnv('INSTAGRAM_TOKEN_ENCRYPTION_KEY',key);
    const helpers=await import('./helpers/test-app');
    resetDatabase=helpers.resetDatabase;
    h=await helpers.createTestApp();
  });
  beforeEach(async()=>{await resetDatabase();vi.unstubAllGlobals();});
  afterAll(async()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();if(h)await h.close();});
  const http=()=>request(h.app.getHttpServer());
  async function start(){
    const r=await http().post('/api/auth/instagram/start').set('Origin',origin).send({next:'/meu'}).expect(201);
    return {cookie:sessionCookie(r.headers,OAUTH_COOKIE),state:new URL(r.body.authorizationUrl).searchParams.get('state')!};
  }
  function mockProvider(){
    const f=vi.fn<typeof fetch>().mockResolvedValueOnce(json({data:[{access_token:'short-test-token',user_id:'12345678901234567',permissions:[BASIC_SCOPE]}]}))
      .mockResolvedValueOnce(json({access_token:'long-test-token',expires_in:60*86400}))
      .mockResolvedValueOnce(json({id:'12345678901234567',user_id:'98765432101234567',username:'creator.test',name:'Creator Test',account_type:'BUSINESS'}));
    vi.stubGlobal('fetch',f);return f;
  }
  it('authenticates, stores encrypted token, refuses dev identity and replay, logs out',async()=>{
    await http().post('/api/auth/instagram/start').set('Origin','https://wrong.example').send({}).expect(403);
    const fl=await start(), provider=mockProvider();
    await http().get('/api/auth/instagram/callback').query({state:fl.state,code:'test-code'}).expect(303).expect('Location','/entrar?instagram=failed');
    expect(provider).not.toHaveBeenCalled();
    const callback=await http().get('/api/auth/instagram/callback').set('Cookie',fl.cookie).query({state:fl.state,code:'test-code'}).expect(303);
    expect(callback.headers.location).toContain('/criar-perfil');
    const cookie=sessionCookie(callback.headers,SESSION_COOKIE);
    const status=await http().get('/api/auth/session').set('Cookie',cookie).expect(200);
    expect(status.body).toMatchObject({adapter:'real',instagramEnabled:true,user:{instagramUsername:'creator.test',grantedScopes:[BASIC_SCOPE]}});
    const user=await h.prisma.user.findUniqueOrThrow({where:{id:status.body.user.userId}});
    expect(user.phone).toBeNull(); expect(user.email).toBeNull(); expect(user.verificationLevel).toBe('NONE');
    expect(await h.prisma.profile.count({where:{userId:user.id}})).toBe(0);
    const identity=await h.prisma.instagramIdentity.findUniqueOrThrow({where:{userId:user.id}});
    expect(decryptToken(identity.encryptedToken,identity.instagramSubject,key)).toBe('long-test-token');
    expect(JSON.stringify(status.body)).not.toContain('long-test-token');
    await http().get('/api/deals').set('X-Dev-User',user.id).expect(401);
    await http().get('/api/auth/instagram/callback').set('Cookie',fl.cookie).query({state:fl.state,code:'test-code'}).expect(303).expect('Location','/entrar?instagram=failed');
    expect(provider).toHaveBeenCalledTimes(3);
    await http().post('/api/auth/logout').set('Cookie',cookie).set('Origin','https://wrong.example').expect(403);
    await http().post('/api/auth/logout').set('Cookie',cookie).set('Origin',origin).expect(204);
    expect((await http().get('/api/auth/session').set('Cookie',cookie).expect(200)).body.user).toBeNull();
    const second=await start();mockProvider();
    const again=await http().get('/api/auth/instagram/callback').set('Cookie',second.cookie).query({state:second.state,code:'second-code'}).expect(303).expect('Location','/meu');
    expect(await h.prisma.instagramIdentity.count()).toBe(1);
    expect((await http().get('/api/auth/session').set('Cookie',sessionCookie(again.headers,SESSION_COOKIE)).expect(200)).body.user.userId).toBe(user.id);
  });
  it('cancellation does not create account and consumes the state',async()=>{
    const flow=await start(), f=mockProvider();
    await http().get('/api/auth/instagram/callback').set('Cookie',flow.cookie).query({state:flow.state,error:'access_denied'}).expect(303).expect('Location','/entrar?instagram=cancelled');
    await http().get('/api/auth/instagram/callback').set('Cookie',flow.cookie).query({state:flow.state,code:'test-code'}).expect(303).expect('Location','/entrar?instagram=failed');
    expect(f).not.toHaveBeenCalled();
    expect(await h.prisma.instagramIdentity.count()).toBe(0);
  });
});
