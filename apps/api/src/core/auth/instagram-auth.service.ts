import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/core/database/prisma.service';
import type { Env } from '@/core/config/env';
import { ATTEMPT_MS, SESSION_MS, authorizationUrl, digest, encryptToken, exchangeInstagram, nonce, safeReturn, validNonce, type InstagramGrant, type InstagramConfig } from './instagram-oauth';

@Injectable()
export class InstagramAuthService {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService<Env,true>) {}

  get enabled(): boolean { return this.config.get('AUTH_ADAPTER',{infer:true}) === 'real'; }
  get providerReady(): boolean { return this.enabled && this.config.get('INSTAGRAM_LOGIN_ENABLED',{infer:true}) !== 'false'; }
  private cfg(): InstagramConfig {
    if (!this.providerReady) throw new ForbiddenException('A ligação Instagram está desactivada.');
    return {
      appId:this.config.get('INSTAGRAM_APP_ID')!, appSecret:this.config.get('INSTAGRAM_APP_SECRET')!,
      redirectUri:this.config.get('INSTAGRAM_REDIRECT_URI')!, graphVersion:this.config.get('INSTAGRAM_GRAPH_VERSION'),
      scopes:[...new Set(this.config.get('INSTAGRAM_SCOPES',{infer:true}).split(',').map(s=>s.trim()))],
      encryptionKey:this.config.get('INSTAGRAM_TOKEN_ENCRYPTION_KEY')!,
    };
  }
  get origin(): string { return new URL(this.config.get('INSTAGRAM_REDIRECT_URI',{infer:true})!).origin; }
  assertOrigin(value?: string): void {
    if (!this.enabled || value !== this.origin) throw new ForbiddenException('Origem inválida.');
  }

  async start(next: unknown, now=new Date()) {
    const cfg=this.cfg(), state=nonce(), browser=nonce();
    await this.prisma.instagramOAuthAttempt.deleteMany({where:{expiresAt:{lte:now}}});
    if (await this.prisma.instagramOAuthAttempt.count() >= 2000) throw new ForbiddenException('Tenta novamente daqui a pouco.');
    await this.prisma.instagramOAuthAttempt.create({data:{stateHash:digest(state),browserHash:digest(browser),returnPath:safeReturn(next),expiresAt:new Date(now.getTime()+ATTEMPT_MS)}});
    return {browser, authorizationUrl:authorizationUrl(cfg,state)};
  }

  private async consume(state: unknown, browser: string | undefined, now: Date) {
    if (!validNonce(state) || !validNonce(browser)) throw new UnauthorizedException('Pedido Instagram inválido ou expirado.');
    const where={stateHash:digest(state),browserHash:digest(browser),expiresAt:{gt:now}};
    const attempt=await this.prisma.instagramOAuthAttempt.findFirst({where});
    if (!attempt || (await this.prisma.instagramOAuthAttempt.deleteMany({where})).count!==1) throw new UnauthorizedException('Pedido Instagram inválido ou expirado.');
    return attempt;
  }

  async finish(input:{state:unknown;browser?:string;code:unknown;denied:boolean;oldSession?:string}, now=new Date()) {
    const cfg=this.cfg();
    const attempt=await this.consume(input.state,input.browser,now);
    if(input.denied) return {cancelled:true as const,returnPath:attempt.returnPath};
    if(typeof input.code!=='string') throw new UnauthorizedException('Código Instagram inválido.');
    const grant=await exchangeInstagram(cfg,input.code,fetch,now);
    const session=nonce();
    const result=await this.persist(grant,encryptToken(grant.accessToken,grant.subject,cfg.encryptionKey),digest(session),input.oldSession,now);
    const next=result.newUser ? '/criar-perfil?role=creator&next='+encodeURIComponent(attempt.returnPath) : attempt.returnPath;
    return {cancelled:false as const,session,next};
  }

  private async persist(grant:InstagramGrant, encryptedToken:string, tokenHash:string, oldSession:string|undefined, now:Date) {
    // A duplicate subject during concurrent first logins is retried once; no username,
    // phone or email is ever used to claim an existing account.
    for (let n=0;n<2;n++) {
      try {
        return await this.prisma.$transaction(async tx=>{
          const identity=await tx.instagramIdentity.findUnique({where:{instagramSubject:grant.subject},include:{user:true}});
          let userId:string;
          const newUser=!identity;
          const values={instagramAccountId:grant.accountId,username:grant.username,grantedScopes:grant.grantedScopes,encryptedToken,tokenExpiresAt:grant.expiresAt};
          if(identity) {
            if(identity.user.status!=='ACTIVE' || identity.instagramAccountId!==grant.accountId) throw new UnauthorizedException('Conta indisponível.');
            userId=identity.userId;
            await tx.instagramIdentity.update({where:{userId},data:values});
          } else {
            // No public Profile or verification level is created from social login.
            const user=await tx.user.create({data:{displayName:grant.displayName,phone:null,email:null,roles:['FAN','CREATOR'],verificationLevel:'NONE',accounts:{create:{type:'INDIVIDUAL'}}}});
            userId=user.id;
            await tx.instagramIdentity.create({data:{userId,instagramSubject:grant.subject,...values}});
          }
          if(validNonce(oldSession)) await tx.authSession.deleteMany({where:{tokenHash:digest(oldSession)}});
          await tx.authSession.deleteMany({where:{userId,expiresAt:{lte:now}}});
          await tx.authSession.create({data:{tokenHash,userId,expiresAt:new Date(now.getTime()+SESSION_MS)}});
          await tx.auditLog.create({data:{actorUserId:userId,actorKind:'USER',action:newUser?'identity.instagram_created':'identity.instagram_login',subjectType:'User',subjectId:userId,metadata:{provider:'instagram',verifiedIdentity:false}}});
          return {newUser};
        });
      } catch(error) {
        if(n===0 && error instanceof Prisma.PrismaClientKnownRequestError && error.code==='P2002') continue;
        // Do not propagate database errors containing broker inputs or tokens.
        if(error instanceof UnauthorizedException) throw error;
        throw new UnauthorizedException('Não foi possível associar a conta Instagram.');
      }
    }
    throw new UnauthorizedException('Não foi possível associar a conta Instagram.');
  }

  async resolve(session:string|undefined,now=new Date()) {
    if(!this.enabled || !validNonce(session)) return null;
    const row=await this.prisma.authSession.findUnique({where:{tokenHash:digest(session)},include:{user:{include:{instagramIdentity:{select:{username:true,grantedScopes:true,tokenExpiresAt:true}}}}}});
    if(!row || row.expiresAt<=now || row.user.status!=='ACTIVE') return null;
    const {id,roles,displayName,instagramIdentity}=row.user;
    return {userId:id,roles,displayName,instagramUsername:instagramIdentity?.username??null,grantedScopes:instagramIdentity?.grantedScopes??[],instagramTokenExpiresAt:instagramIdentity?.tokenExpiresAt.toISOString()??null};
  }
  async logout(session:string|undefined) {
    if(this.enabled && validNonce(session)) await this.prisma.authSession.deleteMany({where:{tokenHash:digest(session)}});
  }
}
