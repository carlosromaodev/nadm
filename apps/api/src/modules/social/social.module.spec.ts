import { describe, expect, it } from 'vitest';
import { validateEnv } from '@/core/config/env';
import { SocialMetricsChain } from './infra/social-metrics.chain';
import { ApifySocialMetricsGateway } from './infra/apify-social-metrics.gateway';
import { BrightDataCliSocialMetricsGateway } from './infra/brightdata-cli-social-metrics.gateway';
import { FakeSocialMetricsGateway } from './infra/fake-social-metrics.gateway';
import { ScrapeSocialMetricsGateway } from './infra/scrape-social-metrics.gateway';
import { InstagramSessionSocialMetricsGateway } from './infra/instagram-session-social-metrics.gateway';
import { buildSocialMetricsGateway, providerOrder } from './social.module';

/** Um `ConfigService` do tamanho do que a fábrica usa. */
function config(raw: Record<string, string>) {
  const env = validateEnv({ DATABASE_URL: 'db', ...raw });
  return { get: (key: keyof typeof env) => env[key] } as never;
}

describe('montagem dos fornecedores de métricas', () => {
  it('sem cadeia declarada, vale o fornecedor único de sempre', () => {
    expect(providerOrder(config({}))).toEqual(['fake']);
    expect(buildSocialMetricsGateway(config({}))).toBeInstanceOf(FakeSocialMetricsGateway);
    expect(buildSocialMetricsGateway(config({ SOCIAL_METRICS_PROVIDER: 'brightdata-cli', BRIGHT_DATA_API_TOKEN: 't' })))
      .toBeInstanceOf(BrightDataCliSocialMetricsGateway);
  });
  it('um só fornecedor na cadeia não embrulha nada', () => {
    const gateway = buildSocialMetricsGateway(config({ SOCIAL_METRICS_PROVIDERS: 'scrape' }));
    expect(gateway).toBeInstanceOf(ScrapeSocialMetricsGateway);
    expect(gateway.supports('tiktok')).toBe(true);
    expect(gateway.supports('facebook')).toBe(true);
    expect(gateway.supports('instagram')).toBe(false);
  });
  it('vários fornecedores viram cadeia, pela ordem escrita', () => {
    const env = {
      SOCIAL_METRICS_PROVIDERS: 'brightdata-cli, apify ,scrape', BRIGHT_DATA_API_TOKEN: 't',
      APIFY_API_TOKEN: 'a', APIFY_INSTAGRAM_ACTOR: 'apify/instagram-profile-scraper',
    };
    expect(providerOrder(config(env))).toEqual(['brightdata-cli', 'apify', 'scrape']);
    expect(buildSocialMetricsGateway(config(env))).toBeInstanceOf(SocialMetricsChain);
  });
  it('a Apify só serve as redes com actor configurado', () => {
    const gateway = buildSocialMetricsGateway(config({
      SOCIAL_METRICS_PROVIDERS: 'apify', APIFY_API_TOKEN: 'a', APIFY_TIKTOK_ACTOR: 'clockworks/tiktok-scraper',
    })) as ApifySocialMetricsGateway;
    expect(gateway.supports('tiktok')).toBe(true);
    expect(gateway.supports('instagram')).toBe(false);
  });
  it('a sessão do Instagram é um fornecedor rápido exclusivo dessa rede', () => {
    const gateway = buildSocialMetricsGateway(config({
      SOCIAL_METRICS_PROVIDERS: 'instagram-session', INSTAGRAM_SESSION_ID: '123%3Aabc',
    })) as InstagramSessionSocialMetricsGateway;
    expect(gateway).toBeInstanceOf(InstagramSessionSocialMetricsGateway);
    expect(gateway.supports('instagram')).toBe(true);
    expect(gateway.supports('tiktok')).toBe(false);
  });
  it('a raspagem respeita a lista de redes, e ignora nomes que não existem', () => {
    const gateway = buildSocialMetricsGateway(config({
      SOCIAL_METRICS_PROVIDERS: 'scrape', SCRAPE_PLATFORMS: 'instagram, marte ,tiktok',
    })) as ScrapeSocialMetricsGateway;
    expect(gateway.supports('instagram')).toBe(true);
    expect(gateway.supports('tiktok')).toBe(true);
    expect(gateway.supports('facebook')).toBe(false);
  });
  it('o CLI é um fallback pago e só serve as redes configuradas', () => {
    const gateway = buildSocialMetricsGateway(config({
      SOCIAL_METRICS_PROVIDERS: 'brightdata-cli', BRIGHT_DATA_API_TOKEN: 't',
      BRIGHT_DATA_CLI_PLATFORMS: 'instagram,facebook, marte', BRIGHT_DATA_UNLOCKER_ZONE: 'cli_unlocker',
    })) as BrightDataCliSocialMetricsGateway;
    expect(gateway).toBeInstanceOf(BrightDataCliSocialMetricsGateway);
    expect(gateway.cost).toBe('paid');
    expect(gateway.supports('instagram')).toBe(true);
    expect(gateway.supports('facebook')).toBe(true);
    expect(gateway.supports('tiktok')).toBe(false);
  });
});
