import { vercelIngress } from './core/auth/vercel-ingress';
import type { Request, Response, NextFunction } from 'express';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import type { Env } from './core/config/env';
import { DomainExceptionFilter } from './core/http/domain-exception.filter';
import { StructuredLogger } from './core/logging/structured.logger';

async function bootstrap(): Promise<void> {
  // `rawBody` é preciso para verificar a assinatura dos webhooks do parceiro
  // sobre os bytes exactos que ele enviou, e não sobre o JSON re-serializado.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
    // Uma linha JSON por evento, já sem telefone completo, documento, destino
    // de levantamento nem conteúdo de mensagem (SDD §15.1).
    logger: new StructuredLogger(),
  });
  // Base64 tem overhead de 4/3; cada ficheiro é validado a 10 MiB após descodificar.
  app.useBodyParser('json', { limit: '15mb' });
  const config = app.get(ConfigService<Env, true>);

  if(config.get('VERCEL_PILOT_OWNER',{infer:true})) {
    const allowed=vercelIngress({owner:config.get('VERCEL_PILOT_OWNER',{infer:true})!,ownerId:config.get('VERCEL_PILOT_OWNER_ID',{infer:true})!,project:config.get('VERCEL_PILOT_PROJECT',{infer:true})!,projectId:config.get('VERCEL_PILOT_PROJECT_ID',{infer:true})!,audience:config.get('VERCEL_PILOT_AUDIENCE',{infer:true})!});
    app.use(async (req:Request,res:Response,next:NextFunction)=>{
      if(!await allowed(req.header('authorization'))) {res.setHeader('Cache-Control','no-store');res.status(401).json({message:'Acesso reservado ao piloto NaDM.'});return;}
      next();
    });
  }
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new DomainExceptionFilter());
  app.enableCors({ origin: config.get('AUTH_ADAPTER', { infer: true }) === 'real' ? new URL(config.get('INSTAGRAM_REDIRECT_URI')!).origin : config.get('CORS_ORIGIN', { infer: true }), credentials: config.get('AUTH_ADAPTER', { infer: true }) === 'real' });
  app.enableShutdownHooks();

  await app.listen(config.get('PORT', { infer: true }));
}

void bootstrap();
