import { describe, expect, it, vi } from 'vitest';
import { SocialProviderError } from '../application/ports/social-metrics.gateway';
import { ScrapeSocialMetricsGateway, extractFromHtml } from './scrape-social-metrics.gateway';

const platforms = ['instagram', 'tiktok'] as const;
function stub(status: number, body: string) {
  return vi.fn(async () => new Response(body, { status, headers: { 'Content-Type': 'text/html' } })) as unknown as typeof fetch;
}

describe('raspagem · leitura do HTML', () => {
  it('lê o inteiro que a própria página traz', () => {
    expect(extractFromHtml('instagram', '<script>{"edge_followed_by":{"count":48200},"x":1}</script>')).toEqual({ status: 'READY', followers: 48200n });
    expect(extractFromHtml('instagram', '{"follower_count":48200}')).toEqual({ status: 'READY', followers: 48200n });
    expect(extractFromHtml('tiktok', '{"followerCount":12400}')).toEqual({ status: 'READY', followers: 12400n });
    expect(extractFromHtml('facebook', '{"follower_count":3100}')).toEqual({ status: 'READY', followers: 3100n });
  });
  it('lê o inteiro exacto que o Facebook publica no OpenGraph das Pages', () => {
    const html = '<meta property="og:description" content="NASA. 28,727,691 followers &#xb7; 100,020 talking about this.">';
    expect(extractFromHtml('facebook', html)).toEqual({ status: 'READY', followers: 28_727_691n });
    expect(extractFromHtml('facebook', '<meta content="LEGO. 15,956,645 followers" name="twitter:description">'))
      .toEqual({ status: 'READY', followers: 15_956_645n });
  });
  it('não inventa um inteiro a partir de abreviações do Facebook', () => {
    expect(extractFromHtml('facebook', '<meta property="og:description" content="Facebook. 154M followers">'))
      .toEqual({ status: 'FAILED', errorCode: 'COUNT_UNAVAILABLE' });
    expect(extractFromHtml('facebook', '<meta property="og:description" content="Page. 1.5 followers">'))
      .toEqual({ status: 'FAILED', errorCode: 'COUNT_UNAVAILABLE' });
  });
  it('**não** aceita a abreviação do og:description', () => {
    const html = '<meta property="og:description" content="48.2K Followers, 312 Following - Nayara">';
    expect(extractFromHtml('instagram', html)).toEqual({ status: 'FAILED', errorCode: 'COUNT_UNAVAILABLE' });
  });
  it('distingue página inexistente de página sem o número', () => {
    expect(extractFromHtml('instagram', "<title>Sorry, this page isn't available.</title>")).toEqual({ status: 'FAILED', errorCode: 'PROFILE_UNAVAILABLE' });
    expect(extractFromHtml('instagram', '<html><body>casca</body></html>')).toEqual({ status: 'FAILED', errorCode: 'COUNT_UNAVAILABLE' });
  });
  it('não confunde a contagem de uma rede com o padrão de outra', () => {
    // `followerCount` é do TikTok; no Instagram também serve, mas `fans` não.
    expect(extractFromHtml('instagram', '{"fans":9999}')).toEqual({ status: 'FAILED', errorCode: 'COUNT_UNAVAILABLE' });
  });
});

describe('raspagem · por onde sai o pedido', () => {
  it('directo vai à própria rede', async () => {
    const http = stub(200, '{"edge_followed_by":{"count":48200}}');
    const gateway = new ScrapeSocialMetricsGateway({ fetcher: 'direct', platforms: [...platforms] }, http);

    expect(await gateway.start('instagram', 'https://www.instagram.com/criador/')).toEqual({ followers: 48200n });
    expect(vi.mocked(http).mock.calls[0][0]).toBe('https://www.instagram.com/criador/');
  });
  it('ScraperAPI leva a chave e o URL codificado', async () => {
    const http = stub(200, '{"followerCount":12400}');
    const gateway = new ScrapeSocialMetricsGateway({ fetcher: 'scraperapi', apiKey: 'chave', platforms: [...platforms] }, http);

    await gateway.start('tiktok', 'https://www.tiktok.com/@criador');
    expect(String(vi.mocked(http).mock.calls[0][0]))
      .toBe('https://api.scraperapi.com/?api_key=chave&url=https%3A%2F%2Fwww.tiktok.com%2F%40criador&render=true');
  });
  it('ScrapingBee usa o seu próprio parâmetro de JavaScript', async () => {
    const http = stub(200, '{"followerCount":12400}');
    const gateway = new ScrapeSocialMetricsGateway({ fetcher: 'scrapingbee', apiKey: 'chave', platforms: [...platforms], renderJs: false }, http);

    await gateway.start('tiktok', 'https://www.tiktok.com/@criador');
    expect(String(vi.mocked(http).mock.calls[0][0])).toContain('app.scrapingbee.com/api/v1/?api_key=chave&url=');
    expect(String(vi.mocked(http).mock.calls[0][0])).toContain('render_js=false');
  });
  it('manda um agente de navegador, senão vem a casca sem o número', async () => {
    const http = stub(200, '{"edge_followed_by":{"count":1}}');
    await new ScrapeSocialMetricsGateway({ fetcher: 'direct', platforms: [...platforms] }, http).start('instagram', 'https://www.instagram.com/criador/');
    const init = vi.mocked(http).mock.calls[0][1] as RequestInit;
    expect(String((init.headers as Record<string, string>)['User-Agent'])).toContain('Mozilla/5.0');
  });
  it('Facebook directo identifica o colector e força inglês para receber OpenGraph exacto', async () => {
    const http = stub(200, '<meta property="og:description" content="NASA. 28,727,691 followers">');
    const gateway = new ScrapeSocialMetricsGateway({ fetcher: 'direct', platforms: ['facebook'] }, http);

    expect(await gateway.start('facebook', 'https://www.facebook.com/nasa/')).toEqual({ followers: 28_727_691n });
    const headers = vi.mocked(http).mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers['User-Agent']).toBe('NaDM-social-metrics/1.0');
    expect(headers['Accept-Language']).toBe('en-US,en;q=0.9');
  });
});

describe('raspagem · disponibilidade e falhas', () => {
  it('sem chave só o modo directo está disponível', () => {
    const direct = new ScrapeSocialMetricsGateway({ fetcher: 'direct', platforms: [...platforms] });
    expect(direct.available).toBe(true);
    expect(direct.cost).toBe('free');
    expect(new ScrapeSocialMetricsGateway({ fetcher: 'scraperapi', platforms: [...platforms] }).available).toBe(false);
    const scraperapi = new ScrapeSocialMetricsGateway({ fetcher: 'scraperapi', apiKey: 'k', platforms: [...platforms] });
    expect(scraperapi.available).toBe(true);
    expect(scraperapi.cost).toBe('paid');
    expect(new ScrapeSocialMetricsGateway({ fetcher: 'scrapingbee', apiKey: 'k', platforms: [...platforms] }).cost).toBe('paid');
    expect(new ScrapeSocialMetricsGateway({ fetcher: 'direct', platforms: [] }).available).toBe(false);
  });
  it('só raspa as redes configuradas', async () => {
    const gateway = new ScrapeSocialMetricsGateway({ fetcher: 'direct', platforms: ['instagram'] }, stub(200, '{"follower_count":1}'));
    expect(gateway.supports('instagram')).toBe(true);
    expect(gateway.supports('facebook')).toBe(false);
    await expect(gateway.start('facebook', 'https://www.facebook.com/criador/')).rejects.toThrow(SocialProviderError);
  });
  it('traduz o estado HTTP sem deixar passar o corpo', async () => {
    for (const [status, code] of [[403, 'PROVIDER_AUTH'], [429, 'PROVIDER_RATE_LIMIT'], [503, 'PROVIDER_UNAVAILABLE']] as const) {
      const gateway = new ScrapeSocialMetricsGateway({ fetcher: 'direct', platforms: [...platforms] }, stub(status, 'segredo'));
      await expect(gateway.start('instagram', 'https://www.instagram.com/criador/')).rejects.toThrow(code);
    }
  });
  it('página sem o número falha para a cadeia poder seguir', async () => {
    const gateway = new ScrapeSocialMetricsGateway({ fetcher: 'direct', platforms: [...platforms] }, stub(200, '<html>casca</html>'));
    await expect(gateway.start('instagram', 'https://www.instagram.com/criador/')).rejects.toThrow(SocialProviderError);
  });
  it('não há snapshot a acompanhar', async () => {
    expect(await new ScrapeSocialMetricsGateway({ fetcher: 'direct', platforms: [...platforms] }).poll())
      .toEqual({ status: 'FAILED', errorCode: 'INVALID_SNAPSHOT' });
  });
});
