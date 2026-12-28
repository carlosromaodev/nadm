import { describe, expect, it, vi } from 'vitest';
import { BrightDataCliSocialMetricsGateway, extractCliFollowers, type BrightDataCliRunner } from './brightdata-cli-social-metrics.gateway';

const url = 'https://www.instagram.com/criador/';
const options = {
  apiKey: 'secret-token',
  zone: 'cli_unlocker',
  platforms: ['instagram', 'tiktok', 'facebook', 'youtube'] as const,
  timeoutMs: 8_000,
  cliEntry: '/app/node_modules/@brightdata/cli/dist/index.js',
};

function gateway(run: BrightDataCliRunner) {
  return new BrightDataCliSocialMetricsGateway({ ...options, platforms: [...options.platforms] }, run);
}

describe('Bright Data CLI', () => {
  it.each(['instagram', 'tiktok', 'youtube'] as const)('aceita uma contagem exacta de %s, incluindo zero', platform => {
    expect(extractCliFollowers(platform, [{ username: 'criador', followers: 0, subscribers: 0 }], 'criador'))
      .toEqual({ status: 'READY', followers: 0n });
    expect(extractCliFollowers(platform, [{ followers_count: '123456789', subscriber_count: '123456789' }], 'criador'))
      .toEqual({ status: 'READY', followers: 123456789n });
  });

  it('não aceita aproximações, gostos ou a contagem de outro perfil', () => {
    expect(extractCliFollowers('instagram', [{ username: 'outro', followers: 20 }], 'criador'))
      .toEqual({ status: 'FAILED', errorCode: 'PROFILE_MISMATCH' });
    for (const value of ['1.2M', '12,000', 1.5, -1, true]) {
      expect(extractCliFollowers('instagram', [{ followers: value, likes: 999 }], 'criador').status).toBe('FAILED');
    }
    expect(extractCliFollowers('facebook', [{ likes: 999 }], 'criador').status).toBe('FAILED');
  });

  it('executa sem shell, passa o token apenas no ambiente e usa primeiro o Unlocker', async () => {
    const run = vi.fn<BrightDataCliRunner>().mockResolvedValue({
      stdout: '<script>{"follower_count":48200}</script>', stderr: '',
    });
    expect(await gateway(run).start('instagram', url)).toEqual({ followers: 48200n });

    const [executable, args, commandOptions] = run.mock.calls[0];
    expect(executable).toBe(process.execPath);
    expect(args).toEqual([
      options.cliEntry, 'scrape', url, '--format', 'html', '--zone', options.zone,
    ]);
    expect(args.join(' ')).not.toContain(options.apiKey);
    expect(commandOptions.env).toMatchObject({
      BRIGHTDATA_API_KEY: options.apiKey,
      BRIGHTDATA_UNLOCKER_ZONE: options.zone,
      NO_COLOR: '1',
    });
    expect(commandOptions.env.DATABASE_URL).toBeUndefined();
  });

  it('quando o HTML não resolve, usa o pipeline de perfil como último recurso', async () => {
    const run = vi.fn<BrightDataCliRunner>()
      .mockResolvedValueOnce({ stdout: '<html>sem contagem exacta</html>', stderr: '' })
      .mockResolvedValueOnce({ stdout: JSON.stringify([{ username: 'criador', followers: 9200 }]), stderr: '' });

    expect(await gateway(run).start('instagram', url)).toEqual({ followers: 9200n });
    expect(run.mock.calls[1][1]).toEqual([
      options.cliEntry, 'pipelines', 'instagram_profiles', url,
      '--format', 'json', '--json', '--timeout', '8',
    ]);
  });

  it('partilha um único timeout entre scrape e pipeline, sem duplicar a espera', async () => {
    let now = 0;
    const run = vi.fn<BrightDataCliRunner>().mockImplementation(async () => {
      now = options.timeoutMs;
      return { stdout: '<html>sem contagem exacta</html>', stderr: '' };
    });
    const limited = new BrightDataCliSocialMetricsGateway({
      ...options, platforms: [...options.platforms], now: () => now,
    }, run);

    await expect(limited.start('instagram', url)).rejects.toMatchObject({ code: 'PROVIDER_UNAVAILABLE' });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('Facebook usa apenas Unlocker porque o CLI não publica pipeline de perfil', async () => {
    const run = vi.fn<BrightDataCliRunner>().mockResolvedValue({ stdout: '<html>sem contagem</html>', stderr: '' });
    await expect(gateway(run).start('facebook', 'https://www.facebook.com/criador/')).rejects.toMatchObject({ code: 'PROVIDER_UNAVAILABLE' });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('YouTube pode usar o pipeline sem zona, mas uma rede sem caminho fica indisponível', async () => {
    const run = vi.fn<BrightDataCliRunner>().mockResolvedValue({
      stdout: JSON.stringify([{ channel_handle: 'criador', subscribers: 1200 }]), stderr: '',
    });
    const withoutZone = new BrightDataCliSocialMetricsGateway({
      apiKey: 'token', platforms: ['youtube', 'facebook'], timeoutMs: 10_000, cliEntry: options.cliEntry,
    }, run);
    expect(withoutZone.supports('youtube')).toBe(true);
    expect(withoutZone.supports('facebook')).toBe(false);
    expect(await withoutZone.start('youtube', 'https://www.youtube.com/@criador')).toEqual({ followers: 1200n });
  });

  it('normaliza erros do processo sem devolver stderr ou token', async () => {
    const auth = vi.fn<BrightDataCliRunner>().mockRejectedValue(Object.assign(new Error('exit 1'), { stderr: 'Invalid API key secret-token' }));
    await expect(gateway(auth).start('instagram', url)).rejects.toMatchObject({ code: 'PROVIDER_AUTH', message: 'PROVIDER_AUTH' });
    const rate = vi.fn<BrightDataCliRunner>().mockRejectedValue(Object.assign(new Error('exit 1'), { stderr: 'Rate limit exceeded' }));
    await expect(gateway(rate).start('instagram', url)).rejects.toMatchObject({ code: 'PROVIDER_RATE_LIMIT' });
  });
});
