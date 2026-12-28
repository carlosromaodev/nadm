import { describe, expect, it, vi } from 'vitest';
import { SocialProviderError } from '../application/ports/social-metrics.gateway';
import { extractInstagramSessionFollowers, InstagramSessionSocialMetricsGateway } from './instagram-session-social-metrics.gateway';

function stub(status: number, body: unknown, headers?: Record<string, string>) {
  return vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status, headers: { 'Content-Type': 'application/json', ...headers },
  })) as unknown as typeof fetch;
}

describe('Instagram com sessão · extracção', () => {
  it('aceita a contagem exacta e confirma o username', () => {
    expect(extractInstagramSessionFollowers({ data: { user: {
      username: 'Criador', edge_followed_by: { count: 48_200 },
    } } }, 'criador')).toEqual({ status: 'READY', followers: 48_200n });
    expect(extractInstagramSessionFollowers({ data: { user: {
      username: 'criador', follower_count: '48200',
    } } }, 'criador')).toEqual({ status: 'READY', followers: 48_200n });
  });

  it('recusa a conta errada, abreviações e payload sem identidade', () => {
    expect(extractInstagramSessionFollowers({ data: { user: {
      username: 'outra', follower_count: 48_200,
    } } }, 'criador')).toEqual({ status: 'FAILED', errorCode: 'PROFILE_MISMATCH' });
    expect(extractInstagramSessionFollowers({ data: { user: {
      username: 'criador', follower_count: '48.2K',
    } } }, 'criador')).toEqual({ status: 'FAILED', errorCode: 'COUNT_UNAVAILABLE' });
    expect(extractInstagramSessionFollowers({ data: { user: { follower_count: 48_200 } } }, 'criador'))
      .toEqual({ status: 'FAILED', errorCode: 'INVALID_RESPONSE' });
  });
});

describe('Instagram com sessão · pedido', () => {
  it('envia a sessão só no Cookie e devolve na mesma chamada', async () => {
    const http = stub(200, { data: { user: { username: 'criador', follower_count: 48_200 } } });
    const gateway = new InstagramSessionSocialMetricsGateway({ sessionId: '123%3Aabc', timeoutMs: 2_000 }, http);

    expect(await gateway.start('instagram', 'https://www.instagram.com/criador/')).toEqual({ followers: 48_200n });
    const [url, init] = vi.mocked(http).mock.calls[0];
    expect(String(url)).toBe('https://www.instagram.com/api/v1/users/web_profile_info/?username=criador');
    expect(String(url)).not.toContain('123%3Aabc');
    expect((init?.headers as Record<string, string>).Cookie).toBe('sessionid=123%3Aabc');
    expect((init?.headers as Record<string, string>)['X-IG-App-ID']).toBe('936619743392459');
    expect((init?.headers as Record<string, string>)['Sec-Fetch-Site']).toBe('same-origin');
  });

  it('só serve Instagram e só quando há sessão', async () => {
    const off = new InstagramSessionSocialMetricsGateway({});
    expect(off.available).toBe(false);
    expect(off.supports('instagram')).toBe(false);
    const on = new InstagramSessionSocialMetricsGateway({ sessionId: 's' }, stub(200, {}));
    expect(on.supports('instagram')).toBe(true);
    expect(on.supports('tiktok')).toBe(false);
    await expect(on.start('tiktok', 'https://www.tiktok.com/@criador')).rejects.toThrow(SocialProviderError);
  });

  it('traduz autenticação, limite e JSON inválido sem expor o corpo', async () => {
    for (const [status, code] of [[401, 'PROVIDER_AUTH'], [403, 'PROVIDER_AUTH'], [429, 'PROVIDER_RATE_LIMIT']] as const) {
      const gateway = new InstagramSessionSocialMetricsGateway({ sessionId: 's' }, stub(status, 'segredo'));
      await expect(gateway.start('instagram', 'https://www.instagram.com/criador/')).rejects.toThrow(code);
    }
    const gateway = new InstagramSessionSocialMetricsGateway({ sessionId: 's' }, stub(200, '{'));
    await expect(gateway.start('instagram', 'https://www.instagram.com/criador/')).rejects.toThrow('PROVIDER_UNAVAILABLE');
  });

  it('abre circuito em autenticação inválida e tenta de novo depois do cooldown', async () => {
    let now = 1_000;
    const http = stub(401, 'segredo');
    const gateway = new InstagramSessionSocialMetricsGateway({
      sessionId: 's', authCooldownMs: 10_000, now: () => now,
    }, http);

    await expect(gateway.start('instagram', 'https://www.instagram.com/criador/')).rejects.toThrow('PROVIDER_AUTH');
    await expect(gateway.start('instagram', 'https://www.instagram.com/criador/')).rejects.toThrow('PROVIDER_AUTH');
    expect(http).toHaveBeenCalledTimes(1);
    now += 10_000;
    await expect(gateway.start('instagram', 'https://www.instagram.com/criador/')).rejects.toThrow('PROVIDER_AUTH');
    expect(http).toHaveBeenCalledTimes(2);
  });

  it('respeita Retry-After no limite e não faz pedidos durante a pausa', async () => {
    let now = 5_000;
    const http = stub(429, 'limite', { 'Retry-After': '30' });
    const gateway = new InstagramSessionSocialMetricsGateway({ sessionId: 's', now: () => now }, http);

    await expect(gateway.start('instagram', 'https://www.instagram.com/criador/')).rejects.toThrow('PROVIDER_RATE_LIMIT');
    now += 29_999;
    await expect(gateway.start('instagram', 'https://www.instagram.com/criador/')).rejects.toThrow('PROVIDER_RATE_LIMIT');
    expect(http).toHaveBeenCalledTimes(1);
    now += 1;
    await expect(gateway.start('instagram', 'https://www.instagram.com/criador/')).rejects.toThrow('PROVIDER_RATE_LIMIT');
    expect(http).toHaveBeenCalledTimes(2);
  });

  it('não tem snapshot para acompanhar', async () => {
    expect(await new InstagramSessionSocialMetricsGateway({ sessionId: 's' }).poll())
      .toEqual({ status: 'FAILED', errorCode: 'INVALID_SNAPSHOT' });
  });
});
