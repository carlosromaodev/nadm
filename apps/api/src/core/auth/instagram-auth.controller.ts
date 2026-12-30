import { Controller, Get, Post, Req, Res, Body } from '@nestjs/common';
import type { Request, Response } from 'express';
import { InstagramAuthService } from './instagram-auth.service';
import { ATTEMPT_MS, SESSION_MS, OAUTH_COOKIE, SESSION_COOKIE, cookieValue } from './instagram-oauth';
import { Public } from './public.decorator';

const cookieOptions={secure:true,httpOnly:true,sameSite:'lax' as const,path:'/'};
function privateResponse(res:Response) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Referrer-Policy','no-referrer');
}

@Controller('auth')
export class InstagramAuthController {
  constructor(private readonly sessions:InstagramAuthService) {}

  @Public()
  @Get('session')
  async session(@Req() req:Request,@Res({passthrough:true}) res:Response) {
    privateResponse(res);
    const user=await this.sessions.resolve(cookieValue(req.headers.cookie,SESSION_COOKIE));
    return {adapter:this.sessions.enabled?'real':'dev',instagramEnabled:this.sessions.providerReady,user};
  }

  @Public()
  @Post('instagram/start')
  async start(@Req() req:Request,@Res({passthrough:true}) res:Response,@Body() body:unknown) {
    privateResponse(res);
    this.sessions.assertOrigin(req.header('origin'));
    const next=body && typeof body==='object' && 'next' in body ? body.next : undefined;
    const flow=await this.sessions.start(next);
    res.cookie(OAUTH_COOKIE,flow.browser,{...cookieOptions,maxAge:ATTEMPT_MS});
    return {authorizationUrl:flow.authorizationUrl};
  }

  @Public()
  @Get('instagram/callback')
  async callback(@Req() req:Request,@Res() res:Response) {
    privateResponse(res);
    if(!this.sessions.providerReady) {res.redirect(303,'/entrar?instagram=unavailable');return;}
    const browser=cookieValue(req.headers.cookie,OAUTH_COOKIE);
    const oldSession=cookieValue(req.headers.cookie,SESSION_COOKIE);
    res.clearCookie(OAUTH_COOKIE,cookieOptions);
    try {
      const result=await this.sessions.finish({state:req.query.state,browser,code:req.query.code,denied:req.query.error==='access_denied',oldSession});
      if(result.cancelled) {res.redirect(303,'/entrar?instagram=cancelled');return;}
      res.cookie(SESSION_COOKIE,result.session,{...cookieOptions,maxAge:SESSION_MS});
      res.redirect(303,result.next);
    } catch {
      // Never return provider errors, authorization codes or tokens to the client.
      res.redirect(303,'/entrar?instagram=failed');
    }
  }

  @Public()
  @Post('logout')
  async logout(@Req() req:Request,@Res() res:Response) {
    privateResponse(res);
    if(this.sessions.enabled) this.sessions.assertOrigin(req.header('origin'));
    await this.sessions.logout(cookieValue(req.headers.cookie,SESSION_COOKIE));
    res.clearCookie(SESSION_COOKIE,cookieOptions);
    res.status(204).end();
  }
}
