import { Logger, Module, type LoggerService } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '@/core/config/env';
import { ProfilesModule } from '@/modules/profiles/profiles.module';
import { SocialAccountsRepository } from './application/ports/social-accounts.repository';
import { SocialMetricsGateway } from './application/ports/social-metrics.gateway';
import { DisconnectSocialAccountUseCase, GetSocialCapabilitiesUseCase, ListSocialAccountsUseCase, PollSocialLookupUseCase, RequestSocialLookupUseCase } from './application/use-cases/social-accounts.use-case';
import { SweepSocialLookupsUseCase } from './application/use-cases/sweep-social-lookups.use-case';
import { SOCIAL_PLATFORMS, type SocialPlatform } from './domain/social-account';
import { ApifySocialMetricsGateway } from './infra/apify-social-metrics.gateway';
import { BrightDataCliSocialMetricsGateway } from './infra/brightdata-cli-social-metrics.gateway';
import { FakeSocialMetricsGateway } from './infra/fake-social-metrics.gateway';
import { PrismaSocialAccountsRepository } from './infra/prisma-social-accounts.repository';
import { ScrapeSocialMetricsGateway } from './infra/scrape-social-metrics.gateway';
import { YouTubeSocialMetricsGateway } from './infra/youtube-social-metrics.gateway';
import { SocialMetricsChain } from './infra/social-metrics.chain';
import { TwitchSocialMetricsGateway } from './infra/twitch-social-metrics.gateway';
import { InstagramSessionSocialMetricsGateway } from './infra/instagram-session-social-metrics.gateway';
import { SOCIAL_LOOKUP_SWEEP_MS, SocialLookupScheduler } from './infra/social-lookup.scheduler';
import { SocialAccountsController } from './http/social-accounts.controller';

/**
 * A ordem em que os fornecedores são tentados.
 *
 * `SOCIAL_METRICS_PROVIDERS` manda; sem ela, vale o `SOCIAL_METRICS_PROVIDER`
 * antigo, para que uma instalação existente continue a funcionar sem mexer no
 * ambiente.
 */
export function providerOrder(config: ConfigService<Env, true>): string[] {
  const chain = config.get('SOCIAL_METRICS_PROVIDERS', { infer: true })
    .split(',').map((item) => item.trim()).filter(Boolean);
  return chain.length ? chain : [config.get('SOCIAL_METRICS_PROVIDER', { infer: true })];
}

function platformList(raw: string): SocialPlatform[] {
  return raw.split(',').map((item) => item.trim())
    .filter((item): item is SocialPlatform => (SOCIAL_PLATFORMS as readonly string[]).includes(item));
}

/**
 * O registo da cadeia vai pelo `Logger` do Nest, que em execução é o
 * `StructuredLogger` instalado no arranque — é lá que o mascaramento vive. O
 * evento só leva o nome do fornecedor, a rede e o desfecho: nada que precise de
 * ser mascarado, e nada que identifique alguém.
 */
export function buildSocialMetricsGateway(config: ConfigService<Env, true>, logger?: LoggerService): SocialMetricsGateway {
  const gateways = providerOrder(config).map((name): SocialMetricsGateway | null => {
    if (name === 'brightdata-cli') return new BrightDataCliSocialMetricsGateway({
      apiKey: config.get('BRIGHT_DATA_API_TOKEN', { infer: true }),
      zone: config.get('BRIGHT_DATA_UNLOCKER_ZONE', { infer: true }),
      platforms: platformList(config.get('BRIGHT_DATA_CLI_PLATFORMS', { infer: true })),
      timeoutMs: config.get('BRIGHT_DATA_CLI_TIMEOUT_MS', { infer: true }),
    });
    if (name === 'apify') return new ApifySocialMetricsGateway({
      token: config.get('APIFY_API_TOKEN', { infer: true }) ?? '',
      // Uma rede sem actor não é tentada — é assim que a Apify se declara
      // incapaz dela e a cadeia passa ao fornecedor seguinte.
      actors: Object.fromEntries(SOCIAL_PLATFORMS
        .map((platform) => [platform, config.get(`APIFY_${platform.toUpperCase()}_ACTOR` as keyof Env, { infer: true }) as string | undefined])
        .filter(([, actor]) => !!actor)),
      inputShape: config.get('APIFY_INPUT_SHAPE', { infer: true }),
      inputShapes: Object.fromEntries(SOCIAL_PLATFORMS
        .map((platform) => [platform, config.get(`APIFY_${platform.toUpperCase()}_INPUT_SHAPE` as keyof Env, { infer: true }) as 'urls' | 'usernames' | undefined])
        .filter(([, shape]) => !!shape)),
      maxTotalChargeUsd: config.get('APIFY_MAX_TOTAL_CHARGE_USD', { infer: true }),
    });
    if (name === 'youtube') return new YouTubeSocialMetricsGateway({
      apiKey: config.get('YOUTUBE_DATA_API_KEY', { infer: true }) ?? '',
      timeoutMs: config.get('SOCIAL_FAST_LOOKUP_TIMEOUT_MS', { infer: true }),
    });
    if (name === 'twitch') return new TwitchSocialMetricsGateway({
      clientId: config.get('TWITCH_CLIENT_ID', { infer: true }),
      timeoutMs: config.get('SOCIAL_FAST_LOOKUP_TIMEOUT_MS', { infer: true }),
    });
    if (name === 'instagram-session') return new InstagramSessionSocialMetricsGateway({
      sessionId: config.get('INSTAGRAM_SESSION_ID', { infer: true }),
      timeoutMs: config.get('SOCIAL_FAST_LOOKUP_TIMEOUT_MS', { infer: true }),
    });
    if (name === 'scrape') {
      const fetcher = config.get('SCRAPE_FETCHER', { infer: true });
      return new ScrapeSocialMetricsGateway({
        fetcher,
        apiKey: config.get('SCRAPE_API_KEY', { infer: true }),
        platforms: platformList(config.get('SCRAPE_PLATFORMS', { infer: true })),
        timeoutMs: fetcher === 'direct' ? config.get('SOCIAL_FAST_LOOKUP_TIMEOUT_MS', { infer: true }) : undefined,
      });
    }
    return null;
  }).filter((gateway): gateway is SocialMetricsGateway => gateway !== null);

  if (!gateways.length) return new FakeSocialMetricsGateway();
  // Um só fornecedor não precisa de cadeia, e assim o comportamento antigo fica
  // literalmente o antigo.
  if (gateways.length === 1) return gateways[0];
  const registo = logger ?? new Logger('social');
  return new SocialMetricsChain(gateways, (event) =>
    registo.log({ message: 'social.lookup', provider: event.provider, platform: event.platform, outcome: event.outcome }),
    {
      fastTimeoutMs: config.get('SOCIAL_FAST_LOOKUP_TIMEOUT_MS', { infer: true }),
      racePaid: config.get('SOCIAL_RACE_PAID_PROVIDERS', { infer: true }),
    });
}

@Module({ imports: [ProfilesModule], controllers: [SocialAccountsController], providers: [
  { provide: SocialAccountsRepository, useClass: PrismaSocialAccountsRepository },
  { provide: SocialMetricsGateway, inject: [ConfigService],
    useFactory: (config: ConfigService<Env, true>) => buildSocialMetricsGateway(config) },
  { provide: SOCIAL_LOOKUP_SWEEP_MS, inject: [ConfigService],
    useFactory: (config: ConfigService<Env, true>) => config.get('SOCIAL_LOOKUP_SWEEP_MS', { infer: true }) },
  GetSocialCapabilitiesUseCase, ListSocialAccountsUseCase, RequestSocialLookupUseCase, PollSocialLookupUseCase, DisconnectSocialAccountUseCase,
  SweepSocialLookupsUseCase, SocialLookupScheduler,
] })
export class SocialModule {}
