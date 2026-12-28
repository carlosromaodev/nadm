import { describe, expect, it, vi } from 'vitest';
import { SocialProviderError } from '../application/ports/social-metrics.gateway';
import { TwitchSocialMetricsGateway, extractTwitchFollowers } from './twitch-social-metrics.gateway';

function stub(status: number, payload: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } })) as unknown as typeof fetch;
}

describe('Twitch · leitura do GQL', () => {
  it('lê o inteiro exacto', () => {
    expect(extractTwitchFollowers({ data: { user: { followers: { totalCount: 19234444 } } } }))
      .toEqual({ status: 'READY', followers: 19234444n });
  });
  it('canal inexistente vem como `user: null`, e isso não é falha do fornecedor', () => {
    expect(extractTwitchFollowers({ data: { user: null } })).toEqual({ status: 'FAILED', errorCode: 'PROFILE_UNAVAILABLE' });
  });
  it('resposta sem a forma esperada é resposta inválida', () => {
    expect(extractTwitchFollowers({})).toEqual({ status: 'FAILED', errorCode: 'INVALID_RESPONSE' });
    expect(extractTwitchFollowers({ data: { user: {} } })).toEqual({ status: 'FAILED', errorCode: 'INVALID_RESPONSE' });
  });
  it('contagem que não seja inteiro exacto não passa', () => {
    expect(extractTwitchFollowers({ data: { user: { followers: { totalCount: '19,2M' } } } }))
      .toEqual({ status: 'FAILED', errorCode: 'COUNT_UNAVAILABLE' });
  });
});

describe('Twitch · HTTP (sem rede)', () => {
  it('pergunta pelo canal e devolve a contagem na mesma volta', async () => {
    const http = stub(200, { data: { user: { followers: { totalCount: 594 } } } });
    const gateway = new TwitchSocialMetricsGateway({}, http);

    expect(await gateway.start('twitch', 'https://www.twitch.tv/carlosromaodev')).toEqual({ followers: 594n });
    const [url, init] = vi.mocked(http).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://gql.twitch.tv/gql');
    expect((init.headers as Record<string, string>)['Client-ID']).toBe('kimne78kx3ncx6brgo4mv6wki5h1ko');
    expect(String(init.body)).toContain('carlosromaodev');
  });
  it('aceita um Client-ID próprio quando o operador o der', async () => {
    const http = stub(200, { data: { user: { followers: { totalCount: 1 } } } });
    await new TwitchSocialMetricsGateway({ clientId: 'meu-id' }, http).start('twitch', 'https://www.twitch.tv/canal');
    expect((vi.mocked(http).mock.calls[0][1] as RequestInit).headers as Record<string, string>).toMatchObject({ 'Client-ID': 'meu-id' });
  });
  it('é rápido e grátis, e só serve a Twitch', () => {
    const gateway = new TwitchSocialMetricsGateway();
    expect(gateway.mode).toBe('fast');
    expect(gateway.cost).toBe('free');
    expect(gateway.supports('twitch')).toBe(true);
    expect(gateway.supports('instagram')).toBe(false);
  });
  it('traduz o estado HTTP sem deixar passar o corpo', async () => {
    for (const [status, code] of [[401, 'PROVIDER_AUTH'], [403, 'PROVIDER_AUTH'], [429, 'PROVIDER_RATE_LIMIT'], [500, 'PROVIDER_UNAVAILABLE']] as const) {
      const gateway = new TwitchSocialMetricsGateway({}, vi.fn(async () => new Response('interno', { status })) as unknown as typeof fetch);
      await expect(gateway.start('twitch', 'https://www.twitch.tv/canal')).rejects.toThrow(code);
    }
  });
  it('canal que não existe falha, para a cadeia poder seguir', async () => {
    const gateway = new TwitchSocialMetricsGateway({}, stub(200, { data: { user: null } }));
    await expect(gateway.start('twitch', 'https://www.twitch.tv/canal')).rejects.toThrow(SocialProviderError);
  });
  it('recusa um URL que não venha do domínio', async () => {
    const gateway = new TwitchSocialMetricsGateway({}, stub(200, { data: { user: { followers: { totalCount: 1 } } } }));
    await expect(gateway.start('twitch', 'https://www.twitch.tv/canal/videos')).rejects.toThrow();
  });
  it('não há snapshot a acompanhar', async () => {
    expect(await new TwitchSocialMetricsGateway().poll()).toEqual({ status: 'FAILED', errorCode: 'INVALID_SNAPSHOT' });
  });
});
