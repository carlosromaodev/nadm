import { describe, expect, it, vi } from 'vitest';
import { SocialProviderError } from '../application/ports/social-metrics.gateway';
import { YouTubeSocialMetricsGateway, extractYouTubeSubscribers } from './youtube-social-metrics.gateway';

function stub(status: number, payload: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } })) as unknown as typeof fetch;
}
const options = { apiKey: 'chave-youtube' };

describe('YouTube · leitura das estatísticas', () => {
  it('lê o inteiro que a API devolve', () => {
    expect(extractYouTubeSubscribers({ items: [{ statistics: { subscriberCount: '48200' } }] }))
      .toEqual({ status: 'READY', followers: 48200n });
  });
  it('canal inexistente não é falha do fornecedor', () => {
    expect(extractYouTubeSubscribers({ items: [] })).toEqual({ status: 'FAILED', errorCode: 'PROFILE_UNAVAILABLE' });
  });
  it('subscritores escondidos não são zero', () => {
    expect(extractYouTubeSubscribers({ items: [{ statistics: { hiddenSubscriberCount: true, subscriberCount: '0' } }] }))
      .toEqual({ status: 'FAILED', errorCode: 'COUNT_UNAVAILABLE' });
  });
  it('resposta sem a forma esperada é resposta inválida', () => {
    expect(extractYouTubeSubscribers({})).toEqual({ status: 'FAILED', errorCode: 'INVALID_RESPONSE' });
    expect(extractYouTubeSubscribers({ items: [{}] })).toEqual({ status: 'FAILED', errorCode: 'INVALID_RESPONSE' });
  });
});

describe('YouTube · HTTP (sem rede)', () => {
  it('pergunta pelo `@` e devolve a contagem na mesma volta', async () => {
    const http = stub(200, { items: [{ statistics: { subscriberCount: '48200' } }] });
    const gateway = new YouTubeSocialMetricsGateway(options, http);

    expect(await gateway.start('youtube', 'https://www.youtube.com/@criador')).toEqual({ followers: 48200n });
    const url = new URL(String(vi.mocked(http).mock.calls[0][0]));
    expect(url.origin + url.pathname).toBe('https://www.googleapis.com/youtube/v3/channels');
    expect(url.searchParams.get('forHandle')).toBe('@criador');
    expect(url.searchParams.get('part')).toBe('statistics');
  });
  it('é rápido e grátis, e por isso pode entrar numa corrida', () => {
    const gateway = new YouTubeSocialMetricsGateway(options);
    expect(gateway.mode).toBe('fast');
    expect(gateway.cost).toBe('free');
  });
  it('só serve o YouTube, e só com chave', () => {
    expect(new YouTubeSocialMetricsGateway({ apiKey: '' }).available).toBe(false);
    const gateway = new YouTubeSocialMetricsGateway(options);
    expect(gateway.supports('youtube')).toBe(true);
    expect(gateway.supports('instagram')).toBe(false);
  });
  it('traduz o estado HTTP sem deixar passar a chave nem o corpo', async () => {
    for (const [status, code] of [[401, 'PROVIDER_AUTH'], [403, 'PROVIDER_AUTH'], [429, 'PROVIDER_RATE_LIMIT'], [500, 'PROVIDER_UNAVAILABLE']] as const) {
      const gateway = new YouTubeSocialMetricsGateway(options, vi.fn(async () => new Response('quota', { status })) as unknown as typeof fetch);
      await expect(gateway.start('youtube', 'https://www.youtube.com/@criador')).rejects.toThrow(code);
    }
  });
  it('sem contagem, falha para a cadeia poder seguir', async () => {
    const gateway = new YouTubeSocialMetricsGateway(options, stub(200, { items: [] }));
    await expect(gateway.start('youtube', 'https://www.youtube.com/@criador')).rejects.toThrow(SocialProviderError);
  });
  it('recusa um URL que não venha do domínio', async () => {
    const gateway = new YouTubeSocialMetricsGateway(options, stub(200, { items: [{ statistics: { subscriberCount: '1' } }] }));
    await expect(gateway.start('youtube', 'https://www.youtube.com/channel/UC123')).rejects.toThrow();
  });
  it('não há snapshot a acompanhar', async () => {
    expect(await new YouTubeSocialMetricsGateway(options).poll()).toEqual({ status: 'FAILED', errorCode: 'INVALID_SNAPSHOT' });
  });
});
