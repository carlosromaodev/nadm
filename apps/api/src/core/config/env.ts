import { z } from 'zod';

const apifyInputShape = z.enum(['urls', 'usernames']);

/** `Boolean('false')` e `true`; por isso `z.coerce.boolean()` não serve para .env. */
const booleanFromEnv = z.preprocess(value => {
  if (typeof value !== 'string') return value;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') return true;
  if (normalized === 'false' || normalized === '0') return false;
  return value;
}, z.boolean());

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3333),
  /** Papel restrito da aplicação: sem UPDATE nem DELETE no razão. */
  DATABASE_URL: z.string().min(1),
  /** Papel dono, só para migrações. Nunca usado pelo processo em execução. */
  DIRECT_DATABASE_URL: z.string().min(1).optional(),
  CORS_ORIGIN: z.string().default('http://localhost:3001'),
  /** Ver DP-04: só `fake` tem implementação enquanto o parceiro não fechar. */
  PAYMENTS_PROVIDER: z.enum(['fake', 'multicaixa']).default('fake'),
  /** Comissão por lado, em pontos base. 500 = 5%. Ver DP-07. */
  PLATFORM_FEE_BP: z.coerce.number().int().min(0).max(10_000).default(500),
  /** Ver DP-01: `dev` recusa arrancar com NODE_ENV=production. */
  AUTH_ADAPTER: z.enum(['dev', 'real']).default('dev'),
  /**
   * Intervalo do varrimento de prazos (T13 e T10), em milissegundos. `0`
   * desliga-o — é o que os testes ponta a ponta usam, porque lá quem manda no
   * tempo é o teste e não o relógio da máquina.
   */
  DEAL_DEADLINE_SWEEP_MS: z.coerce.number().int().min(0).default(60_000),
  /**
   * Levantamento mínimo, em cêntimos de Kwanza. 500 000 = 5 000,00 Kz. Cada
   * ordem ao parceiro tem custo fixo, e abaixo disto não compensa (RN-054).
   */
  MINIMUM_PAYOUT_MINOR: z.coerce.number().int().min(0).default(500_000),
  /**
   * Intervalo da reconciliação, em milissegundos. `0` desliga-a. O valor por
   * omissão é de hora a hora e não diário: uma divergência de dinheiro
   * descoberta ao fim de um dia já teve um dia para crescer.
   */
  RECONCILIATION_SWEEP_MS: z.coerce.number().int().min(0).default(3_600_000),
  /** Ver DP-03: só `fake` tem implementação enquanto os fornecedores não fecharem. */
  NOTIFICATIONS_PROVIDER: z.enum(['fake', 'real']).default('fake'),
  /**
   * Um só fornecedor, como era. Continua a valer, e entra no início da cadeia.
   */
  SOCIAL_METRICS_PROVIDER: z.enum(['fake', 'brightdata-cli', 'instagram-session', 'youtube', 'twitch', 'apify', 'scrape']).default('fake'),
  /**
   * A cadeia declarada. A execução agrupa os próprios/grátis primeiro e deixa
   * `brightdata-cli` — pago — para o fallback. Dentro de cada etapa, o primeiro
   * que devolver contagem ganha; quem falhar passa a vez. Vazio significa «usa
   * o que estiver em `SOCIAL_METRICS_PROVIDER`».
   */
  SOCIAL_METRICS_PROVIDERS: z.string().trim().default(''),
  APIFY_API_TOKEN: z.string().trim().min(1).optional(),
  /** `utilizador/actor` ou `utilizador~actor`, como a Apify os identifica. */
  APIFY_INSTAGRAM_ACTOR: z.string().trim().min(3).optional(),
  APIFY_TIKTOK_ACTOR: z.string().trim().min(3).optional(),
  APIFY_FACEBOOK_ACTOR: z.string().trim().min(3).optional(),
  APIFY_YOUTUBE_ACTOR: z.string().trim().min(3).optional(),
  APIFY_X_ACTOR: z.string().trim().min(3).optional(),
  APIFY_LINKEDIN_ACTOR: z.string().trim().min(3).optional(),
  APIFY_TWITCH_ACTOR: z.string().trim().min(3).optional(),
  APIFY_THREADS_ACTOR: z.string().trim().min(3).optional(),
  /** Compatibilidade; cada rede pode substituir este formato. */
  APIFY_INPUT_SHAPE: apifyInputShape.default('urls'),
  APIFY_INSTAGRAM_INPUT_SHAPE: apifyInputShape.optional(),
  APIFY_TIKTOK_INPUT_SHAPE: apifyInputShape.optional(),
  APIFY_FACEBOOK_INPUT_SHAPE: apifyInputShape.optional(),
  APIFY_YOUTUBE_INPUT_SHAPE: apifyInputShape.optional(),
  APIFY_X_INPUT_SHAPE: apifyInputShape.optional(),
  APIFY_LINKEDIN_INPUT_SHAPE: apifyInputShape.optional(),
  APIFY_TWITCH_INPUT_SHAPE: apifyInputShape.optional(),
  APIFY_THREADS_INPUT_SHAPE: apifyInputShape.optional(),
  /** Tecto por execução para actores com cobrança por evento/resultado. */
  APIFY_MAX_TOTAL_CHARGE_USD: z.coerce.number().positive().max(100).optional(),
  /** Por onde sai o pedido do HTML público: sem serviço, ou por um com IPs rotativos. */
  SCRAPE_FETCHER: z.enum(['direct', 'scraperapi', 'scrapingbee']).default('direct'),
  SCRAPE_API_KEY: z.string().trim().min(1).optional(),
  /** TikTok publica JSON; Facebook Pages publica o inteiro no OpenGraph. */
  SCRAPE_PLATFORMS: z.string().trim().default('tiktok,facebook'),
  /** Janela única para as fontes próprias/grátis antes de activar o fallback pago. */
  SOCIAL_FAST_LOOKUP_TIMEOUT_MS: z.coerce.number().int().min(250).max(10_000).default(1_800),
  /** Tecto percebido pelo cliente; o fornecedor pago pode concluir em segundo plano. */
  SOCIAL_LOOKUP_RESPONSE_BUDGET_MS: z.coerce.number().int().min(250).max(10_000).default(2_500),
  /** Worker que acompanha snapshots externos; 0 desliga. */
  SOCIAL_LOOKUP_SWEEP_MS: z.coerce.number().int().min(0).max(60_000).default(5_000),
  /**
   * Pôr **também** os fornecedores pagos a correr em paralelo. Fica mais rápido
   * e passa a custar uma recolha por concorrente em cada consulta, ganhe quem
   * ganhar. Os grátis correm sempre em paralelo, e esses não cobram por perder.
   */
  SOCIAL_RACE_PAID_PROVIDERS: booleanFromEnv.default(false),
  /** Sessão de uma conta operacional dedicada; nunca a palavra-passe do utilizador NaDM. */
  INSTAGRAM_SESSION_ID: z.string().trim().min(1).max(4096)
    .refine(value => !/[;\r\n]/.test(value), 'O sessionid não pode conter separadores de cabeçalho.').optional(),
  BRIGHT_DATA_API_TOKEN: z.string().trim().min(1).optional(),
  /**
   * O CLI recebe o token e a zona por variáveis próprias no processo filho.
   * Nunca lê o resto do ambiente da API nem depende de `brightdata login`.
   */
  BRIGHT_DATA_UNLOCKER_ZONE: z.string().trim().min(1).optional(),
  BRIGHT_DATA_CLI_PLATFORMS: z.string().trim().default('instagram,tiktok,facebook,threads,x,youtube'),
  BRIGHT_DATA_CLI_TIMEOUT_MS: z.coerce.number().int().min(5_000).max(300_000).default(90_000),
  /** API oficial: channels.list?forHandle=…&part=statistics. */
  YOUTUBE_DATA_API_KEY: z.string().trim().min(1).optional(),
  /**
   * `Client-ID` para o GQL público da Twitch. Sem isto usa-se o do cliente web,
   * que a própria Twitch publica — é um identificador, não um segredo.
   */
  TWITCH_CLIENT_ID: z.string().trim().min(1).optional(),
  SMS_PROVIDER: z.enum(['fake', 'ombala']).default('fake'),
  /** Segredo distinto das credenciais SMS, para proteger os códigos e os limites por IP. */
  REGISTRATION_OTP_SECRET: z.string().min(32).optional(),
  OMBALA_API_BASE_URL: z.string().url().refine(value => new URL(value).protocol === 'https:', 'Usa HTTPS.').default('https://api.useombala.ao'),
  OMBALA_API_TOKEN: z.string().trim().min(1).optional(),
  /** Referência local opcional: reutiliza só a chave, sem copiar o .env do outro projecto. */
  OMBALA_CREDENTIALS_FILE: z.string().startsWith('/').optional(),
  OMBALA_SMS_DEFAULT_SENDER: z.string().regex(/^[A-Za-z0-9 _-]{3,16}$/).default('NaDM'),
  /**
   * Intervalo do despacho de notificações, em milissegundos. `0` desliga-o.
   * Curto de propósito: uma notificação atrasada meia hora já não serve.
   */
  OUTBOX_SWEEP_MS: z.coerce.number().int().min(0).default(15_000),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(source: Record<string, unknown>): Env {
  const result = envSchema.superRefine((env, ctx) => {
    const chain = env.SOCIAL_METRICS_PROVIDERS.split(',').map((item) => item.trim()).filter(Boolean);
    const usa = (name: string) => chain.includes(name) || (chain.length === 0 && env.SOCIAL_METRICS_PROVIDER === name);
    for (const name of chain) {
      if (!['brightdata-cli', 'instagram-session', 'youtube', 'twitch', 'apify', 'scrape', 'fake'].includes(name))
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['SOCIAL_METRICS_PROVIDERS'], message: `Fornecedor desconhecido: ${name}.` });
    }
    if (usa('brightdata-cli') && !env.BRIGHT_DATA_API_TOKEN)
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['BRIGHT_DATA_API_TOKEN'], message: 'Necessário com Bright Data CLI.' });
    if (usa('apify') && !env.APIFY_API_TOKEN)
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['APIFY_API_TOKEN'], message: 'Necessário com a Apify.' });
    if (usa('youtube') && !env.YOUTUBE_DATA_API_KEY)
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['YOUTUBE_DATA_API_KEY'], message: 'Necessário com a API oficial do YouTube.' });
    if (usa('apify') && !env.APIFY_INSTAGRAM_ACTOR && !env.APIFY_TIKTOK_ACTOR && !env.APIFY_FACEBOOK_ACTOR &&
      !env.APIFY_YOUTUBE_ACTOR && !env.APIFY_X_ACTOR && !env.APIFY_LINKEDIN_ACTOR && !env.APIFY_TWITCH_ACTOR && !env.APIFY_THREADS_ACTOR)
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['APIFY_INSTAGRAM_ACTOR'], message: 'Indica o actor de pelo menos uma rede.' });
    if (usa('instagram-session') && !env.INSTAGRAM_SESSION_ID)
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['INSTAGRAM_SESSION_ID'], message: 'Necessário com a consulta autenticada do Instagram.' });
    if (usa('scrape') && env.SCRAPE_FETCHER !== 'direct' && !env.SCRAPE_API_KEY)
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['SCRAPE_API_KEY'], message: 'Necessário com ScraperAPI ou ScrapingBee.' });
    if (env.SMS_PROVIDER === 'ombala' && !env.OMBALA_API_TOKEN && !env.OMBALA_CREDENTIALS_FILE)
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['OMBALA_API_TOKEN'], message: 'Necessário com Ombala.' });
  }).safeParse(source);

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');

    throw new Error(`Invalid environment variables:\n${issues}`);
  }

  return result.data;
}
