import { describe, expect, it } from 'vitest';
import { validateEnv } from './env';

describe('validateEnv', () => {
  it('applies defaults when only the required vars are present', () => {
    const env = validateEnv({ DATABASE_URL: 'file:./dev.db' });

    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3333,
      DATABASE_URL: 'file:./dev.db',
      CORS_ORIGIN: 'http://localhost:3001',
      PAYMENTS_PROVIDER: 'fake',
      PLATFORM_FEE_BP: 500,
      AUTH_ADAPTER: 'dev',
      DEAL_DEADLINE_SWEEP_MS: 60_000,
      MINIMUM_PAYOUT_MINOR: 500_000,
      RECONCILIATION_SWEEP_MS: 3_600_000,
      NOTIFICATIONS_PROVIDER: 'fake',
      OUTBOX_SWEEP_MS: 15_000,
      SCRAPE_PLATFORMS: 'tiktok,facebook',
      SOCIAL_FAST_LOOKUP_TIMEOUT_MS: 1_800,
      SOCIAL_LOOKUP_RESPONSE_BUDGET_MS: 2_500,
      SOCIAL_LOOKUP_SWEEP_MS: 5_000,
      BRIGHT_DATA_CLI_PLATFORMS: 'instagram,tiktok,facebook,threads,x,youtube',
      BRIGHT_DATA_CLI_TIMEOUT_MS: 90_000,
    });
  });

  it('recusa uma comissão fora do intervalo de pontos base', () => {
    expect(() =>
      validateEnv({ DATABASE_URL: 'file:./dev.db', PLATFORM_FEE_BP: '10001' }),
    ).toThrowError(/PLATFORM_FEE_BP/);
  });

  it('recusa um parceiro de pagamentos sem implementação', () => {
    expect(() =>
      validateEnv({ DATABASE_URL: 'file:./dev.db', PAYMENTS_PROVIDER: 'stripe' }),
    ).toThrowError(/PAYMENTS_PROVIDER/);
  });

  it('coerces PORT from the string the process actually provides', () => {
    const env = validateEnv({ DATABASE_URL: 'file:./dev.db', PORT: '8080' });

    expect(env.PORT).toBe(8080);
  });

  it('rejects a missing DATABASE_URL instead of booting a broken app', () => {
    expect(() => validateEnv({})).toThrowError(/DATABASE_URL/);
  });

  it('rejects an unknown NODE_ENV', () => {
    expect(() =>
      validateEnv({ DATABASE_URL: 'file:./dev.db', NODE_ENV: 'staging' }),
    ).toThrowError(/NODE_ENV/);
  });
  it('exige credenciais só ao seleccionar os fornecedores reais', () => {
    expect(() => validateEnv({ DATABASE_URL: 'db', SOCIAL_METRICS_PROVIDER: 'brightdata-cli' })).toThrow(/BRIGHT_DATA_API_TOKEN/);
    // A cadeia exige a chave de cada fornecedor que lá esteja, e recusa nomes inventados.
    expect(() => validateEnv({ DATABASE_URL: 'db', SOCIAL_METRICS_PROVIDERS: 'apify' })).toThrow(/APIFY_API_TOKEN/);
    expect(() => validateEnv({ DATABASE_URL: 'db', SOCIAL_METRICS_PROVIDERS: 'apify', APIFY_API_TOKEN: 't' })).toThrow(/APIFY_INSTAGRAM_ACTOR/);
    expect(() => validateEnv({ DATABASE_URL: 'db', SOCIAL_METRICS_PROVIDERS: 'scrape', SCRAPE_FETCHER: 'scraperapi' })).toThrow(/SCRAPE_API_KEY/);
    expect(() => validateEnv({ DATABASE_URL: 'db', SOCIAL_METRICS_PROVIDERS: 'instagram-session' })).toThrow(/INSTAGRAM_SESSION_ID/);
    expect(validateEnv({ DATABASE_URL: 'db', SOCIAL_METRICS_PROVIDERS: 'instagram-session', INSTAGRAM_SESSION_ID: '123%3Aabc' }))
      .toMatchObject({ INSTAGRAM_SESSION_ID: '123%3Aabc' });
    expect(() => validateEnv({ DATABASE_URL: 'db', SOCIAL_METRICS_PROVIDERS: 'brightdata-cli,inventado', BRIGHT_DATA_API_TOKEN: 't' })).toThrow(/inventado/);
    // Raspagem directa não precisa de chave nenhuma.
    expect(validateEnv({ DATABASE_URL: 'db', SOCIAL_METRICS_PROVIDERS: 'scrape' })).toMatchObject({ SCRAPE_FETCHER: 'direct' });
    // Com a cadeia declarada, o valor antigo deixa de ser o que decide.
    expect(validateEnv({ DATABASE_URL: 'db', SOCIAL_METRICS_PROVIDERS: 'scrape', SOCIAL_METRICS_PROVIDER: 'brightdata-cli' }).SOCIAL_METRICS_PROVIDERS).toBe('scrape');
    expect(() => validateEnv({ DATABASE_URL: 'db', SMS_PROVIDER: 'ombala' })).toThrow(/OMBALA_API_TOKEN/);
    expect(validateEnv({ DATABASE_URL: 'db', SMS_PROVIDER: 'ombala', OMBALA_CREDENTIALS_FILE: '/secure/uorconnect.env' }).SMS_PROVIDER).toBe('ombala');
    expect(validateEnv({ DATABASE_URL: 'db' })).toMatchObject({ SMS_PROVIDER: 'fake', SOCIAL_METRICS_PROVIDER: 'fake' });
  });
  it('interpreta booleanos do .env sem transformar a string "false" em true', () => {
    expect(validateEnv({ DATABASE_URL: 'db', SOCIAL_RACE_PAID_PROVIDERS: 'false' }).SOCIAL_RACE_PAID_PROVIDERS).toBe(false);
    expect(validateEnv({ DATABASE_URL: 'db', SOCIAL_RACE_PAID_PROVIDERS: '0' }).SOCIAL_RACE_PAID_PROVIDERS).toBe(false);
    expect(validateEnv({ DATABASE_URL: 'db', SOCIAL_RACE_PAID_PROVIDERS: 'true' }).SOCIAL_RACE_PAID_PROVIDERS).toBe(true);
    expect(validateEnv({ DATABASE_URL: 'db', SOCIAL_RACE_PAID_PROVIDERS: '1' }).SOCIAL_RACE_PAID_PROVIDERS).toBe(true);
  });
  it('recusa SMS por HTTP e remetentes inválidos', () => {
    expect(() => validateEnv({ DATABASE_URL: 'db', OMBALA_API_BASE_URL: 'http://unsafe.test' })).toThrow(/OMBALA_API_BASE_URL/);
    expect(() => validateEnv({ DATABASE_URL: 'db', OMBALA_SMS_DEFAULT_SENDER: 'NaDM <script>' })).toThrow(/OMBALA_SMS_DEFAULT_SENDER/);
  });
});
