import { describe, expect, it, vi } from 'vitest';
import { SocialMetricsGateway, SocialProviderError, type LookupResult, type LookupStart } from '../application/ports/social-metrics.gateway';
import type { SocialPlatform } from '../domain/social-account';
import { SocialMetricsChain } from './social-metrics.chain';

/** Um fornecedor de mentira, com o comportamento que cada teste precisa. */
class Stub extends SocialMetricsGateway {
  readonly starts: string[] = [];
  readonly polls: string[] = [];
  constructor(
    readonly key: string,
    readonly available: boolean,
    private readonly behaviour: {
      start?: LookupStart | 'throw';
      poll?: LookupResult;
      platforms?: SocialPlatform[];
      mode?: 'fast' | 'snapshot';
      cost?: 'free' | 'paid';
      /** Atraso artificial, para uma corrida ter um vencedor previsível. */
      delayMs?: number;
    } = {},
  ) {
    super();
    // Campos próprios, e não getters: a classe base declara `mode`/`cost` como
    // propriedades, e uma propriedade da base sombreia um getter do protótipo.
    this.mode = behaviour.mode ?? 'snapshot';
    this.cost = behaviour.cost ?? 'paid';
  }
  readonly mode: 'fast' | 'snapshot';
  readonly cost: 'free' | 'paid';
  supports(platform: SocialPlatform) {
    return this.behaviour.platforms ? this.behaviour.platforms.includes(platform) : true;
  }
  async start(_platform: SocialPlatform, profileUrl: string): Promise<LookupStart> {
    this.starts.push(profileUrl);
    if (this.behaviour.delayMs) await new Promise(resolve => setTimeout(resolve, this.behaviour.delayMs));
    if (!this.behaviour.start || this.behaviour.start === 'throw') throw new SocialProviderError('PROVIDER_UNAVAILABLE');
    return this.behaviour.start;
  }
  async poll(_platform: SocialPlatform, snapshotId: string): Promise<LookupResult> {
    this.polls.push(snapshotId);
    return this.behaviour.poll ?? { status: 'FAILED', errorCode: 'INVALID_SNAPSHOT' };
  }
}

const url = 'https://www.instagram.com/criador/';

describe('cadeia de fornecedores · arranque', () => {
  it('fica com o primeiro que responde, e não chama os seguintes', async () => {
    const primeiro = new Stub('brightdata', true, { start: { snapshotId: 's_1' } });
    const segundo = new Stub('apify', true, { start: { followers: 48200n } });
    const chain = new SocialMetricsChain([primeiro, segundo]);

    expect(await chain.start('instagram', url)).toEqual({ snapshotId: 'brightdata:s_1' });
    expect(segundo.starts).toEqual([]);
  });
  it('quem falha passa a vez ao seguinte', async () => {
    const primeiro = new Stub('brightdata', true, { start: 'throw' });
    const segundo = new Stub('apify', true, { start: { followers: 48200n } });
    const chain = new SocialMetricsChain([primeiro, segundo]);

    expect(await chain.start('instagram', url)).toEqual({ followers: 48200n });
    expect(primeiro.starts).toHaveLength(1);
    expect(segundo.starts).toEqual([url]);
  });
  it('salta quem está indisponível ou não serve a rede, sem lhe pedir nada', async () => {
    const desligado = new Stub('brightdata', false, { start: { followers: 1n } });
    const outraRede = new Stub('scrape', true, { start: { followers: 2n }, platforms: ['tiktok'] });
    const serve = new Stub('apify', true, { start: { followers: 3n } });
    const chain = new SocialMetricsChain([desligado, outraRede, serve]);

    expect(await chain.start('instagram', url)).toEqual({ followers: 3n });
    expect(desligado.starts).toEqual([]);
    expect(outraRede.starts).toEqual([]);
  });
  it('sem ninguém disponível, é indisponibilidade e não uma contagem a zero', async () => {
    const chain = new SocialMetricsChain([new Stub('brightdata', false), new Stub('apify', false)]);
    expect(chain.available).toBe(false);
    await expect(chain.start('instagram', url)).rejects.toThrow(SocialProviderError);
  });
  it('se todos falharem, sobe o último erro — nunca um resultado inventado', async () => {
    const chain = new SocialMetricsChain([new Stub('brightdata', true, { start: 'throw' }), new Stub('apify', true, { start: 'throw' })]);
    await expect(chain.start('instagram', url)).rejects.toThrow(SocialProviderError);
  });
  it('não tenta duas vezes o mesmo fornecedor no mesmo pedido', async () => {
    const um = new Stub('brightdata', true, { start: 'throw' });
    const chain = new SocialMetricsChain([um, new Stub('apify', true, { start: { followers: 7n } })]);
    await chain.start('instagram', url);
    expect(um.starts).toHaveLength(1);
  });
});

describe('cadeia de fornecedores · acompanhamento', () => {
  it('encaminha o snapshot para quem o abriu, com o nome retirado', async () => {
    const dono = new Stub('brightdata', true, { poll: { status: 'READY', followers: 48200n } });
    const outro = new Stub('apify', true, { poll: { status: 'READY', followers: 1n } });
    const chain = new SocialMetricsChain([dono, outro]);

    expect(await chain.poll('instagram', 'brightdata:s_1', 'criador')).toEqual({ status: 'READY', followers: 48200n });
    expect(dono.polls).toEqual(['s_1']);
    expect(outro.polls).toEqual([]);
  });
  it('pendente continua pendente, sem acordar outro fornecedor', async () => {
    const dono = new Stub('brightdata', true, { poll: { status: 'PENDING' } });
    const outro = new Stub('apify', true, { start: { followers: 1n } });
    const chain = new SocialMetricsChain([dono, outro]);

    expect(await chain.poll('instagram', 'brightdata:s_1', 'criador')).toEqual({ status: 'PENDING' });
    expect(outro.starts).toEqual([]);
  });
  it('falha no acompanhamento passa ao seguinte e devolve a contagem dele', async () => {
    const dono = new Stub('brightdata', true, { poll: { status: 'FAILED', errorCode: 'PROFILE_UNAVAILABLE' } });
    const socorro = new Stub('apify', true, { start: { followers: 12400n } });
    const chain = new SocialMetricsChain([dono, socorro]);

    expect(await chain.poll('tiktok', 'brightdata:s_1', 'criador')).toEqual({ status: 'READY', followers: 12400n });
    // O URL reconstruído é o do domínio, o mesmo que o pedido original usou.
    expect(socorro.starts).toEqual(['https://www.tiktok.com/@criador']);
  });
  it('se ninguém salvar, fica a falha original e não uma genérica', async () => {
    const dono = new Stub('brightdata', true, { poll: { status: 'FAILED', errorCode: 'PROFILE_MISMATCH' } });
    const chain = new SocialMetricsChain([dono, new Stub('apify', true, { start: 'throw' })]);

    expect(await chain.poll('instagram', 'brightdata:s_1', 'criador')).toEqual({ status: 'FAILED', errorCode: 'PROFILE_MISMATCH' });
  });
  it('snapshot de um fornecedor que já não está configurado recomeça noutro', async () => {
    const socorro = new Stub('apify', true, { start: { followers: 3100n } });
    const chain = new SocialMetricsChain([socorro]);

    expect(await chain.poll('instagram', 'desaparecido:s_1', 'criador')).toEqual({ status: 'READY', followers: 3100n });
  });
  it('quem falhou no acompanhamento não é tentado outra vez no socorro', async () => {
    const dono = new Stub('brightdata', true, { poll: { status: 'FAILED', errorCode: 'PROFILE_UNAVAILABLE' }, start: { followers: 9n } });
    const chain = new SocialMetricsChain([dono]);

    expect(await chain.poll('instagram', 'brightdata:s_1', 'criador')).toEqual({ status: 'FAILED', errorCode: 'PROFILE_UNAVAILABLE' });
    expect(dono.starts).toEqual([]);
  });
});

describe('cadeia de fornecedores · registo', () => {
  it('diz quem respondeu e como, sem segredos pelo meio', async () => {
    const eventos: unknown[] = [];
    const chain = new SocialMetricsChain(
      [new Stub('brightdata', true, { start: 'throw' }), new Stub('apify', true, { start: { followers: 5n } })],
      (event) => eventos.push(event),
    );
    await chain.start('instagram', url);

    expect(eventos).toEqual([
      { provider: 'brightdata', platform: 'instagram', outcome: 'failed' },
      { provider: 'apify', platform: 'instagram', outcome: 'ready' },
    ]);
    expect(JSON.stringify(eventos)).not.toContain('token');
  });
  it('um registo em baixo não estraga uma consulta já paga', async () => {
    const registo = vi.fn(() => { throw new Error('registo em baixo'); });
    const chain = new SocialMetricsChain([new Stub('brightdata', true, { start: 'throw' }), new Stub('apify', true, { start: { followers: 5n } })], registo);

    expect(await chain.start('instagram', url)).toEqual({ followers: 5n });
    expect(registo).toHaveBeenCalledTimes(2);
  });
});

describe('cadeia de fornecedores · a corrida', () => {
  const rapido = (key: string, followers: bigint, delayMs = 0, cost: 'free' | 'paid' = 'free') =>
    new Stub(key, true, { start: { followers }, mode: 'fast', cost, delayMs });

  it('os grátis arrancam ao mesmo tempo e ganha o primeiro a responder', async () => {
    const lento = rapido('scrape', 1n, 40);
    const veloz = rapido('youtube', 48200n, 0);
    const chain = new SocialMetricsChain([lento, veloz]);

    expect(await chain.start('instagram', url)).toEqual({ followers: 48200n });
    // O lento arrancou na mesma: a corrida é paralela, não uma fila.
    expect(lento.starts).toHaveLength(1);
  });
  it('um grátis a responder poupa o pago e o snapshot', async () => {
    const pago = rapido('apify', 2n, 0, 'paid');
    const snapshot = new Stub('brightdata', true, { start: { snapshotId: 's_1' } });
    const chain = new SocialMetricsChain([snapshot, pago, rapido('scrape', 48200n)]);

    expect(await chain.start('instagram', url)).toEqual({ followers: 48200n });
    expect(pago.starts).toEqual([]);
    expect(snapshot.starts).toEqual([]);
  });
  it('sem grátis a responder a tempo, passa aos pagos — um de cada vez', async () => {
    const preso = rapido('scrape', 9n, 400);
    const primeiroPago = new Stub('apify', true, { start: 'throw', mode: 'fast', cost: 'paid' });
    const segundoPago = rapido('outro', 12400n, 0, 'paid');
    const chain = new SocialMetricsChain([preso, primeiroPago, segundoPago], undefined, { fastTimeoutMs: 20 });

    expect(await chain.start('tiktok', 'https://www.tiktok.com/@criador')).toEqual({ followers: 12400n });
    expect(preso.starts).toHaveLength(1);
    expect(primeiroPago.starts).toHaveLength(1);
  });
  it('com `racePaid`, os pagos também correm juntos — e isso custa duas recolhas', async () => {
    const um = rapido('apify', 1n, 30, 'paid');
    const dois = rapido('outro', 2n, 0, 'paid');
    const chain = new SocialMetricsChain([um, dois], undefined, { fastTimeoutMs: 50, racePaid: true });

    expect(await chain.start('instagram', url)).toEqual({ followers: 2n });
    expect(um.starts).toHaveLength(1);
    expect(dois.starts).toHaveLength(1);
  });
  it('quando ninguém é rápido, o snapshot continua a ser a saída', async () => {
    const chain = new SocialMetricsChain([
      new Stub('scrape', true, { start: 'throw', mode: 'fast', cost: 'free' }),
      new Stub('brightdata', true, { start: { snapshotId: 's_9' } }),
    ], undefined, { fastTimeoutMs: 50 });

    expect(await chain.start('instagram', url)).toEqual({ snapshotId: 'brightdata~scrape,brightdata:s_9' });
  });
  it('um `fast` mal declarado que devolva snapshot não ganha a corrida', async () => {
    const enganador = new Stub('scrape', true, { start: { snapshotId: 's_x' }, mode: 'fast', cost: 'free' });
    const chain = new SocialMetricsChain([enganador, new Stub('brightdata', true, { start: { snapshotId: 's_1' } })], undefined, { fastTimeoutMs: 50 });

    expect(await chain.start('instagram', url)).toEqual({ snapshotId: 'brightdata~scrape,brightdata:s_1' });
  });

  it('não repete fontes rápidas quando o snapshot falha mais tarde', async () => {
    const rapidoFalha = new Stub('scrape', true, { start: 'throw', mode: 'fast', cost: 'free' });
    const snapshot = new Stub('snapshot', true, {
      start: { snapshotId: 's_1' }, poll: { status: 'FAILED', errorCode: 'PROFILE_UNAVAILABLE' },
    });
    const chain = new SocialMetricsChain([rapidoFalha, snapshot], undefined, { fastTimeoutMs: 20 });

    const started = await chain.start('instagram', url);
    expect(started).toEqual({ snapshotId: 'snapshot~scrape,snapshot:s_1' });
    expect(await chain.poll('instagram', started.snapshotId, 'criador'))
      .toEqual({ status: 'FAILED', errorCode: 'PROFILE_UNAVAILABLE' });
    expect(rapidoFalha.starts).toHaveLength(1);
  });
});
