import { SocialMetricsGateway, SocialProviderError, type LookupResult, type LookupStart } from '../application/ports/social-metrics.gateway';
import type { SocialPlatform } from '../domain/social-account';
import { exactCount, handleFromUrl } from './apify-social-metrics.gateway';

/**
 * Leitura directa da página pública.
 *
 * Vai buscar o HTML do perfil e procura a contagem **exacta** que a própria
 * página traz no seu estado embutido. É o fornecedor mais barato e o menos
 * estável: as redes mudam a marcação sem avisar. Como não custa por pedido, a
 * cadeia tenta-a antes dos fallbacks pagos.
 *
 * O HTML pode vir por um serviço de fetch com IPs rotativos — o ScraperAPI
 * (`api.scraperapi.com?api_key=…&url=…&render=true`) e o ScrapingBee
 * (`app.scrapingbee.com/api/v1/?api_key=…&url=…&render_js=true`) têm o mesmo
 * formato de GET — ou directamente, sem serviço nenhum. Directo é o que mais
 * depressa apanha um bloqueio; serve para experimentar, não para produção.
 *
 * **Uma abreviação não é uma contagem.** «48,2 mil seguidores» no `og:description`
 * não entra: perde as centenas, e um número aproximado num argumento de venda é
 * pior do que a ausência dele. Sem inteiro exacto, devolve `COUNT_UNAVAILABLE` e
 * a cadeia segue.
 */

export type ScrapeFetcher = 'direct' | 'scraperapi' | 'scrapingbee';

export interface ScrapeOptions {
  fetcher: ScrapeFetcher;
  apiKey?: string;
  /** Rede a rede: raspar o Facebook devolve gostos de página, não seguidores. */
  platforms: SocialPlatform[];
  renderJs?: boolean;
  timeoutMs?: number;
}

/**
 * Os sítios onde cada rede publica a contagem **exacta** no HTML da página.
 *
 * Uma lista vazia diz que a rede não publica um inteiro que se possa ler daqui —
 * e então este fornecedor declara-se incapaz dela, em vez de devolver um número
 * a fingir. É o caso do YouTube, que arredonda o que publica desde 2019, e o do
 * LinkedIn, cujo perfil pessoal público não traz a contagem de todo.
 */
const PATTERNS: Record<SocialPlatform, RegExp[]> = {
  instagram: [
    /"edge_followed_by"\s*:\s*\{\s*"count"\s*:\s*(\d{1,16})/,
    /"follower_count"\s*:\s*(\d{1,16})/,
    /"followerCount"\s*:\s*(\d{1,16})/,
  ],
  tiktok: [
    /"followerCount"\s*:\s*(\d{1,16})/,
    /"fans"\s*:\s*(\d{1,16})/,
  ],
  facebook: [
    /"follower_count"\s*:\s*(\d{1,16})/,
    /"followers_count"\s*:\s*(\d{1,16})/,
  ],
  // O Threads corre sobre a mesma infra-estrutura do Instagram e usa as mesmas
  // chaves no estado embutido.
  threads: [
    /"follower_count"\s*:\s*(\d{1,16})/,
    /"followerCount"\s*:\s*(\d{1,16})/,
  ],
  x: [
    /"followers_count"\s*:\s*(\d{1,16})/,
    /"follower_count"\s*:\s*(\d{1,16})/,
  ],
  twitch: [
    /"followers"\s*:\s*\{\s*"totalCount"\s*:\s*(\d{1,16})/,
    /"followersCount"\s*:\s*(\d{1,16})/,
  ],
  // O YouTube publica «48,2 mil subscritores» e mais nada. Converter isso seria
  // inventar as centenas; a contagem do YouTube tem de vir de um fornecedor que
  // devolva o inteiro.
  youtube: [],
  linkedin: [],
};

function metaAttribute(tag: string, name: string): string | null {
  const match = new RegExp(`\\b${name}\\s*=\\s*(["'])(.*?)\\1`, 'i').exec(tag);
  return match?.[2] ?? null;
}

/**
 * O Facebook publica a contagem exacta das Pages em `og:description`, mas só
 * para clientes HTTP que se identificam como tal. Um User-Agent que finge ser
 * Chrome recebe hoje uma página de erro; por isso o pedido directo usa o nome
 * real do nosso colector e força inglês para manter o sufixo estável.
 */
function facebookOpenGraphFollowers(html: string): bigint | null {
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    const property = (metaAttribute(tag, 'property') ?? metaAttribute(tag, 'name'))?.toLowerCase();
    if (property !== 'og:description' && property !== 'description' && property !== 'twitter:description') continue;
    const content = metaAttribute(tag, 'content');
    if (!content) continue;
    // Vírgulas são separadores de milhares no `en-US`; pontos, K e M são
    // deliberadamente recusados para nunca transformar aproximação em inteiro.
    const count = /(?:^|[^\d,.])((?:\d{1,3}(?:,\d{3})+)|\d+)\s+followers\b/i.exec(content)?.[1];
    if (!count) continue;
    const exact = exactCount(count.replaceAll(',', ''));
    if (exact !== null) return exact;
  }
  return null;
}

export function extractFromHtml(platform: SocialPlatform, html: string): LookupResult {
  for (const pattern of PATTERNS[platform]) {
    const found = pattern.exec(html);
    const count = found ? exactCount(found[1]) : null;
    if (count !== null) return { status: 'READY', followers: count };
  }
  if (platform === 'facebook') {
    const count = facebookOpenGraphFollowers(html);
    if (count !== null) return { status: 'READY', followers: count };
  }
  // Distingue «a página não existe» de «a página existe e não diz o número».
  if (/página não está disponível|Page Not Found|Sorry, this page isn't available|Couldn't find this account/i.test(html)) {
    return { status: 'FAILED', errorCode: 'PROFILE_UNAVAILABLE' };
  }
  return { status: 'FAILED', errorCode: 'COUNT_UNAVAILABLE' };
}

export class ScrapeSocialMetricsGateway extends SocialMetricsGateway {
  readonly key: string;
  readonly mode = 'fast' as const;
  /**
   * Campo próprio, atribuído no construtor: a classe base declara `cost` como
   * propriedade, e uma propriedade da base sombreia um getter do protótipo.
   */
  readonly cost: 'free' | 'paid';
  constructor(private readonly options: ScrapeOptions, private readonly http: typeof fetch = fetch) {
    super();
    // Só a leitura directa é gratuita. ScraperAPI e ScrapingBee
    // cobram pelo pedido e nunca devem entrar numa corrida paga por acidente.
    this.cost = options.fetcher === 'direct' ? 'free' : 'paid';
    this.key = 'scrape';
  }

  get available(): boolean {
    if (!this.options.platforms.length) return false;
    return this.options.fetcher === 'direct' || !!this.options.apiKey;
  }

  /**
   * Os fetchers desta classe são GET. O fallback Bright Data saiu daqui e é
   * executado exclusivamente pelo `BrightDataCliSocialMetricsGateway`.
   */
  private pedido(platform: SocialPlatform, profileUrl: string): [string, RequestInit] {
    const directFacebook = platform === 'facebook' && this.options.fetcher === 'direct';
    const comum: RequestInit = {
      redirect: 'follow', signal: AbortSignal.timeout(this.options.timeoutMs ?? 45_000),
      headers: {
        // Sem um agente de navegador, a maioria das redes devolve uma casca sem
        // o estado embutido onde a contagem vive.
        'User-Agent': directFacebook
          ? 'NaDM-social-metrics/1.0'
          : 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Mobile Safari/537.36',
        'Accept-Language': directFacebook ? 'en-US,en;q=0.9' : 'pt-PT,pt;q=0.9,en;q=0.8',
      },
    };
    return [this.endpoint(profileUrl), comum];
  }

  supports(platform: SocialPlatform): boolean {
    return this.available && this.options.platforms.includes(platform) && PATTERNS[platform].length > 0;
  }

  private endpoint(profileUrl: string): string {
    const target = encodeURIComponent(profileUrl);
    const key = encodeURIComponent(this.options.apiKey ?? '');
    const render = this.options.renderJs ?? true;
    if (this.options.fetcher === 'scraperapi') return `https://api.scraperapi.com/?api_key=${key}&url=${target}&render=${render}`;
    if (this.options.fetcher === 'scrapingbee') return `https://app.scrapingbee.com/api/v1/?api_key=${key}&url=${target}&render_js=${render}`;
    return profileUrl;
  }

  async start(platform: SocialPlatform, profileUrl: string): Promise<LookupStart> {
    if (!this.supports(platform)) throw new SocialProviderError('PROVIDER_UNAVAILABLE');
    handleFromUrl(platform, profileUrl);

    const [alvo, init] = this.pedido(platform, profileUrl);
    const response = await this.http(alvo, init);
    if (!response.ok) throw new SocialProviderError(response.status === 401 || response.status === 403 ? 'PROVIDER_AUTH'
      : response.status === 429 ? 'PROVIDER_RATE_LIMIT' : 'PROVIDER_UNAVAILABLE');

    const result = extractFromHtml(platform, await response.text());
    if (result.status !== 'READY') throw new SocialProviderError('PROVIDER_UNAVAILABLE');
    return { followers: result.followers };
  }

  /** Síncrono: não há snapshot para acompanhar. */
  async poll(): Promise<LookupResult> {
    return { status: 'FAILED', errorCode: 'INVALID_SNAPSHOT' };
  }
}
