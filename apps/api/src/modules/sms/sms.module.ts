import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '@/core/config/env';
import { resolveOmbalaToken } from '@/core/config/ombala-credentials';
import { SmsGateway } from './application/ports/sms.gateway';
import { FakeSmsGateway } from './infra/fake-sms.gateway';
import { OmbalaSmsGateway } from './infra/ombala-sms.gateway';
@Module({ providers: [{ provide: SmsGateway, inject: [ConfigService], useFactory: async (config: ConfigService<Env, true>) =>
  config.get('SMS_PROVIDER', { infer: true }) === 'ombala' ? new OmbalaSmsGateway({
    baseUrl: config.get('OMBALA_API_BASE_URL', { infer: true }), token: await resolveOmbalaToken(config.get('OMBALA_API_TOKEN', { infer: true }), config.get('OMBALA_CREDENTIALS_FILE', { infer: true })),
    sender: config.get('OMBALA_SMS_DEFAULT_SENDER', { infer: true }),
  }) : new FakeSmsGateway() }], exports: [SmsGateway] })
export class SmsModule {}
