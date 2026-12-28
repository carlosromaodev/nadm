import { describe, expect, it, vi } from 'vitest';
import { SocialProviderError } from '../application/ports/social-metrics.gateway';
import { ApifySocialMetricsGateway, exactCount, extractApifyFollowers } from './apify-social-metrics.gateway';

const options = { token: 'apify-token', actors: { instagram: 'apify/instagram-profile-scraper', tiktok: 'clockworks~tiktok-scraper' } };

function stub(status: number, payload: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } })) as unknown as typeof fetch;
}

describe('contagem exacta', () => {
  it('aceita inteiros e strings de dígitos', () => {
    expect(exactCount(48200)).toBe(48200n);
    expect(exactCount('48200')).toBe(48200n);
    expect(exactCount(0)).toBe(0n);
  });
  it('recusa abreviações, decimais e negativos — um número aproximado não é a contagem', () => {
    for (const value of ['48.2K', '48,2 mil', 48.5, -1, '', null, undefined, {}]) expect(exactCount(value)).toBeNull();
  });
});

describe('Apify · leitura do item', () => {
  it('lê a contagem qualquer que seja o nome do campo', () => {
    for (const row of [{ followersCount: 48200 }, { followers_count: 48200 }, { followerCount: '48200' }, { fans: 48200 }]) {
      expect(extractApifyFollowers('instagram', [row], 'criador')).toEqual({ status: 'READY', followers: 48200n });
    }
  });
  it('lê a contagem dentro de authorMeta, stats ou user', () => {
    expect(extractApifyFollowers('tiktok', [{ authorMeta: { fans: 12400 } }], 'criador')).toEqual({ status: 'READY', followers: 12400n });
    expect(extractApifyFollowers('tiktok', [{ stats: { followerCount: 12400 } }], 'criador')).toEqual({ status: 'READY', followers: 12400n });
  });
  it('recusa a conta errada em vez de devolver a contagem dela', () => {
    expect(extractApifyFollowers('instagram', [{ username: 'outra.pessoa', followersCount: 90000 }], 'criador'))
      .toEqual({ status: 'FAILED', errorCode: 'PROFILE_MISMATCH' });
    expect(extractApifyFollowers('instagram', [{ username: 'criador', followersCount: 90000 }], 'criador'))
      .toEqual({ status: 'READY', followers: 90000n });
  });
  it('distingue perfil indisponível de contagem ausente', () => {
    expect(extractApifyFollowers('instagram', [{ error: 'not found' }], 'criador')).toEqual({ status: 'FAILED', errorCode: 'PROFILE_UNAVAILABLE' });
    expect(extractApifyFollowers('instagram', [{ username: 'criador' }], 'criador')).toEqual({ status: 'FAILED', errorCode: 'COUNT_UNAVAILABLE' });
    expect(extractApifyFollowers('instagram', [], 'criador')).toEqual({ status: 'FAILED', errorCode: 'INVALID_RESPONSE' });
  });
  it('não converte «48.2K» em 48 200', () => {
    expect(extractApifyFollowers('instagram', [{ followersCount: '48.2K' }], 'criador')).toEqual({ status: 'FAILED', errorCode: 'COUNT_UNAVAILABLE' });
  });
});

describe('Apify · HTTP (sem rede)', () => {
  it('chama run-sync do actor da rede e devolve a contagem na mesma volta', async () => {
    const http = stub(201, [{ username: 'criador', followersCount: 48200 }]);
    const gateway = new ApifySocialMetricsGateway(options, http);

    expect(await gateway.start('instagram', 'https://www.instagram.com/criador/')).toEqual({ followers: 48200n });
    const [url, init] = vi.mocked(http).mock.calls[0] as [string, RequestInit];
    // `maxItems` trava o actor no servidor: sem ele, um actor com preço por
    // resultado pode devolver (e cobrar) muito mais do que o perfil pedido.
    expect(url).toBe('https://api.apify.com/v2/acts/apify~instagram-profile-scraper/run-sync-get-dataset-items?clean=true&limit=1&maxItems=1');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toMatchObject({ directUrls: ['https://www.instagram.com/criador/'], resultsLimit: 1 });
  });
  it('aceita o actor escrito com ~ ou com /', async () => {
    const http = stub(201, [{ authorMeta: { fans: 12400 } }]);
    await new ApifySocialMetricsGateway(options, http).start('tiktok', 'https://www.tiktok.com/@criador');
    expect(String(vi.mocked(http).mock.calls[0][0])).toContain('/acts/clockworks~tiktok-scraper/');
  });
  it('envia só o nome de utilizador quando o actor é desse formato', async () => {
    const http = stub(201, [{ followersCount: 1 }]);
    await new ApifySocialMetricsGateway({ ...options, inputShape: 'usernames' }, http).start('instagram', 'https://www.instagram.com/criador/');
    expect(JSON.parse(String((vi.mocked(http).mock.calls[0][1] as RequestInit).body))).toEqual({ usernames: ['criador'], resultsLimit: 1 });
  });
  it('traduz o estado HTTP em código controlado, sem corpo nem token', async () => {
    for (const [status, code] of [[401, 'PROVIDER_AUTH'], [403, 'PROVIDER_AUTH'], [429, 'PROVIDER_RATE_LIMIT'], [500, 'PROVIDER_UNAVAILABLE']] as const) {
      const gateway = new ApifySocialMetricsGateway(options, vi.fn(async () => new Response('segredo do fornecedor', { status })) as unknown as typeof fetch);
      await expect(gateway.start('instagram', 'https://www.instagram.com/criador/')).rejects.toThrow(code);
    }
  });
  it('sem contagem no item, falha para a cadeia poder seguir', async () => {
    const gateway = new ApifySocialMetricsGateway(options, stub(201, [{ username: 'criador' }]));
    await expect(gateway.start('instagram', 'https://www.instagram.com/criador/')).rejects.toThrow(SocialProviderError);
  });
  it('rede sem actor não é tentada', async () => {
    const gateway = new ApifySocialMetricsGateway(options, stub(201, []));
    expect(gateway.supports('facebook')).toBe(false);
    expect(gateway.supports('instagram')).toBe(true);
    await expect(gateway.start('facebook', 'https://www.facebook.com/criador/')).rejects.toThrow(SocialProviderError);
  });
  it('sem token não está disponível', () => {
    expect(new ApifySocialMetricsGateway({ token: '', actors: { instagram: 'a/b' } }).available).toBe(false);
    expect(new ApifySocialMetricsGateway({ token: 't', actors: {} }).available).toBe(false);
    expect(new ApifySocialMetricsGateway(options).available).toBe(true);
  });
  it('recusa um URL que não venha do domínio', async () => {
    const gateway = new ApifySocialMetricsGateway(options, stub(201, [{ followersCount: 1 }]));
    await expect(gateway.start('instagram', 'https://www.instagram.com/criador/../outro/')).rejects.toThrow();
  });
  it('não há snapshot a acompanhar num fornecedor síncrono', async () => {
    expect(await new ApifySocialMetricsGateway(options).poll()).toEqual({ status: 'FAILED', errorCode: 'INVALID_SNAPSHOT' });
  });
});
