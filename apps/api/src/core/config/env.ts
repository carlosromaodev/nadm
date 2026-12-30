import { z } from 'zod';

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
  INSTAGRAM_LOGIN_ENABLED: z.enum(['true','false']).optional(),
  VERCEL_PILOT_OWNER: z.string().regex(/^[a-z0-9-]+$/).optional(),
  VERCEL_PILOT_OWNER_ID: z.string().optional(),
  VERCEL_PILOT_PROJECT: z.string().regex(/^[a-z0-9-]+$/).optional(),
  VERCEL_PILOT_PROJECT_ID: z.string().optional(),
  VERCEL_PILOT_AUDIENCE: z.string().url().optional(),
  INSTAGRAM_APP_ID: z.string().regex(/^\d+$/).optional(),
  INSTAGRAM_APP_SECRET: z.string().min(16).optional(),
  INSTAGRAM_REDIRECT_URI: z.string().url().optional(),
  INSTAGRAM_TOKEN_ENCRYPTION_KEY: z.string().regex(/^[a-f0-9]{64}$/i).optional(),
  INSTAGRAM_GRAPH_VERSION: z.string().regex(/^v\d+\.\d+$/).default('v27.0'),
  INSTAGRAM_SCOPES: z.string().default('instagram_business_basic'),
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
   * Intervalo do despacho de notificações, em milissegundos. `0` desliga-o.
   * Curto de propósito: uma notificação atrasada meia hora já não serve.
   */
  OUTBOX_SWEEP_MS: z.coerce.number().int().min(0).default(15_000),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(source: Record<string, unknown>): Env {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');

    throw new Error(`Invalid environment variables:\n${issues}`);
  }

  const env = result.data;
  if (env.AUTH_ADAPTER === 'real') {
    if (env.NODE_ENV === 'production') throw new Error('Instagram login em ensaio; produção continua bloqueada até DP-01 e revisão de segurança.');
    if (env.PAYMENTS_PROVIDER !== 'fake' || env.NOTIFICATIONS_PROVIDER !== 'fake') throw new Error('Ensaio Instagram não pode activar pagamentos ou notificações reais.');
    if (!env.INSTAGRAM_REDIRECT_URI || !env.INSTAGRAM_TOKEN_ENCRYPTION_KEY || (env.INSTAGRAM_LOGIN_ENABLED !== 'false' && (!env.INSTAGRAM_APP_ID || !env.INSTAGRAM_APP_SECRET)))
      throw new Error('Configura Instagram App ID, segredo, callback HTTPS e chave de cifra.');
    const callback = new URL(env.INSTAGRAM_REDIRECT_URI);
    if (callback.protocol !== 'https:' || callback.username || callback.password || callback.search || callback.hash ||
        callback.pathname !== '/api/auth/instagram/callback')
      throw new Error('INSTAGRAM_REDIRECT_URI deve ser o callback HTTPS exacto /api/auth/instagram/callback.');
    const permitted = new Set(['instagram_business_basic','instagram_business_content_publish','instagram_business_manage_comments','instagram_business_manage_messages','instagram_business_manage_insights']);
    const scopes = env.INSTAGRAM_SCOPES.split(',').map(s=>s.trim());
    if (!scopes.includes('instagram_business_basic') || scopes.some(s=>!permitted.has(s)))
      throw new Error('INSTAGRAM_SCOPES exige instagram_business_basic e apenas permissões suportadas.');
  }
  const gateway=[env.VERCEL_PILOT_OWNER,env.VERCEL_PILOT_OWNER_ID,env.VERCEL_PILOT_PROJECT,env.VERCEL_PILOT_PROJECT_ID,env.VERCEL_PILOT_AUDIENCE];
  if(gateway.some(Boolean) && (!gateway.every(Boolean) || env.AUTH_ADAPTER!=='real' || new URL(env.VERCEL_PILOT_AUDIENCE!).protocol!=='https:')) throw new Error('Acesso Vercel exige projecto, equipa, audiência HTTPS e autenticação real.');
  return env;
}
