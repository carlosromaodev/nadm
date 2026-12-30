import { CanActivate, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { InstagramAuthService } from './instagram-auth.service';
import { cookieValue, SESSION_COOKIE } from './instagram-oauth';
import { IS_PUBLIC } from './public.decorator';

/** Real mode never considers X-Dev-User, not even in a public route. */
export class SessionAuthGuard implements CanActivate {
  constructor(private readonly sessions:InstagramAuthService,private readonly reflector:Reflector) {}
  async canActivate(context:ExecutionContext):Promise<boolean> {
    const publicRoute=this.reflector.getAllAndOverride<boolean>(IS_PUBLIC,[context.getHandler(),context.getClass()]);
    const req=context.switchToHttp().getRequest<Request>();
    const session=await this.sessions.resolve(cookieValue(req.headers.cookie,SESSION_COOKIE));
    if(!session) {
      if(publicRoute) return true;
      throw new UnauthorizedException('Inicia sessão na NaDM.');
    }
    if(!['GET','HEAD','OPTIONS'].includes(req.method)) this.sessions.assertOrigin(req.header('origin'));
    req.auth={userId:session.userId,roles:session.roles};
    return true;
  }
}
