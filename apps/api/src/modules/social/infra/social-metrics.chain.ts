import { SocialMetricsGateway, SocialProviderError, type LookupResult, type LookupStart } from '../application/ports/social-metrics.gateway';
import { socialProfileUrl, type SocialPlatform } from '../domain/social-account';

/**
 * A cadeia de fornecedores: **corrida entre os grátis, fila para os pagos**.
 *
 * O caminho lento era tentar um de cada vez e poder abrir logo uma recolha paga
 * e demorada, mesmo havendo um fornecedor gratuito capaz de responder em
 * segundos. A ordem de configuração passava à frente da rapidez e do custo.
 *
 * Agora há três tempos:
 *
 * 1. **Corrida.** Todos os fornecedores `fast` e `free` que servem a rede
 *    arrancam ao mesmo tempo; o primeiro inteiro ganha. Nenhum deles cobra por
 *    perder, e é aqui que a espera desaparece.
 * 2. **Os pagos síncronos**, um de cada vez — ou também em corrida, se o
 *    operador aceitar pagar as recolhas que perdem (`racePaid`). Uma corrida
 *    paga custa tantas recolhas quantos os concorrentes; por isso não é o
 *    padrão.
 * 3. **O snapshot**, em último: abre uma recolha e responde mais tarde.
 *
 * Quem falha passa a vez, em qualquer dos três tempos.
 *
 * Duas decisões que não são detalhe:
 *
 * 1. **O snapshot leva o nome de quem o abriu** (`provider:s_123`). Sem isso, o
 *    acompanhamento podia ir pedir a outro fornecedor um identificador que não é
 *    dele — e a resposta seria «snapshot inválido» em vez da contagem.
 * 2. **Uma falha descoberta no acompanhamento também troca de fornecedor.** É o
 *    caso comum de um fornecedor aceitar o pedido e só mais tarde dizer que não
 *    conseguiu. Aí a cadeia recomeça no seguinte, em vez de
 *    devolver a falha a quem só quer o seu número.
 *
 * Cada tentativa é um pedido possivelmente cobrado. A cadeia nunca tenta duas
 * vezes o mesmo fornecedor para o mesmo pedido.
 */

export interface ChainOptions {
  /** Quanto tempo a corrida espera antes de passar ao tempo seguinte. */
  fastTimeoutMs?: number;
  /** Pôr os pagos síncronos também em corrida. Custa uma recolha por concorrente. */
  racePaid?: boolean;
}

export class SocialMetricsChain extends SocialMetricsGateway {
  readonly key = 'chain';
  readonly mode = 'fast' as const;
  readonly cost = 'free' as const;
  constructor(
    private readonly providers: SocialMetricsGateway[],
    /** Para o registo: diz quem respondeu, sem tocar em segredos. */
    private readonly onResolved: (event: { provider: string; platform: SocialPlatform; outcome: 'ready' | 'pending' | 'failed' }) => void = () => {},
    private readonly options: ChainOptions = {},
  ) { super(); }

  /**
   * A corrida: todos ao mesmo tempo, ganha o primeiro inteiro.
   *
   * Não usa `Promise.any` porque precisa de registar cada derrota e de não
   * deixar uma rejeição tardia por tratar. Quem perde continua até ao fim —
   * abortar um HTTP não cancela a recolha do outro lado, e fingir que cancela
   * seria pior do que deixá-la acabar.
   */
  private race(platform: SocialPlatform, profileUrl: string, runners: SocialMetricsGateway[], timeoutMs?: number): Promise<bigint | null> {
    if (!runners.length) return Promise.resolve(null);
    return new Promise<bigint | null>(resolve => {
      let pendentes = runners.length;
      let decidido = false;
      const desistir = timeoutMs && timeoutMs > 0
        ? setTimeout(() => terminar(null), timeoutMs)
        : null;
      const terminar = (value: bigint | null) => {
        if (decidido) return;
        decidido = true;
        if (desistir) clearTimeout(desistir);
        resolve(value);
      };
      desistir?.unref?.();
      for (const runner of runners) {
        runner.start(platform, profileUrl).then(started => {
          if ('followers' in started) {
            this.note(runner.key, platform, 'ready');
            terminar(started.followers);
            return;
          }
          // Um `fast` que devolva snapshot está mal declarado; não conta.
          this.note(runner.key, platform, 'failed');
        }).catch(() => {
          this.note(runner.key, platform, 'failed');
        }).finally(() => {
          pendentes -= 1;
          if (pendentes === 0) terminar(null);
        });
      }
    });
  }

  /** Um registo em baixo não estraga uma consulta que já foi paga. */
  private note(provider: string, platform: SocialPlatform, outcome: 'ready' | 'pending' | 'failed'): void {
    try { this.onResolved({ provider, platform, outcome }); } catch { /* O resultado vale mais do que a linha de registo. */ }
  }

  get available(): boolean {
    return this.providers.some(provider => provider.available);
  }

  supports(platform: SocialPlatform): boolean {
    return this.providers.some(provider => provider.available && provider.supports(platform));
  }

  /** Quem pode tentar esta rede, pela ordem de configuração. */
  private candidates(platform: SocialPlatform, skip: string[] = []): SocialMetricsGateway[] {
    return this.providers.filter(provider => {
      if (!provider.available || skip.includes(provider.key)) return false;
      return provider.supports(platform);
    });
  }

  /**
   * O formato historico e `provider:snapshot`. Um fallback assincrono acrescenta
   * a lista de fornecedores ja tentados (`provider~a,b:snapshot`) para que um
   * poll posterior nunca volte a abrir um trigger que ja foi pago.
   */
  private route(snapshotId: string): { key: string | null; raw: string; attempted: string[] } {
    const separator = snapshotId.indexOf(':');
    if (separator <= 0) return { key: null, raw: snapshotId, attempted: [] };
    const route = snapshotId.slice(0, separator);
    const marker = route.indexOf('~');
    const key = marker < 0 ? route : route.slice(0, marker);
    const attempted = marker < 0 ? [key] : route.slice(marker + 1).split(',').filter(Boolean);
    return { key, raw: snapshotId.slice(separator + 1), attempted: [...new Set([...attempted, key])] };
  }

  private snapshot(provider: SocialMetricsGateway, raw: string, attempted: string[]): string {
    const history = [...new Set([...attempted, provider.key])];
    return history.length === 1 ? `${provider.key}:${raw}` : `${provider.key}~${history.join(',')}:${raw}`;
  }

  async start(platform: SocialPlatform, profileUrl: string, skip: string[] = []): Promise<LookupStart> {
    const candidates = this.candidates(platform, skip);
    if (!candidates.length) throw new SocialProviderError('PROVIDER_UNAVAILABLE');

    const rapidos = candidates.filter(provider => provider.mode === 'fast');
    const gratis = rapidos.filter(provider => provider.cost === 'free');
    const pagos = rapidos.filter(provider => provider.cost === 'paid');
    const snapshots = candidates.filter(provider => provider.mode !== 'fast');
    // Tudo o que arrancar entra nesta rota. Se um snapshot falhar mais tarde,
    // o poll não volta a insistir nos mesmos fornecedores nem duplica custos.
    const attempted = [...skip];

    // 1. A corrida dos grátis: nenhum deles cobra por perder.
    attempted.push(...gratis.map(provider => provider.key));
    const ganho = await this.race(platform, profileUrl, gratis, this.options.fastTimeoutMs);
    if (ganho !== null) return { followers: ganho };

    // 2. Os pagos síncronos: em fila, para pagar uma recolha e não várias —
    //    salvo se o operador preferir a velocidade ao custo.
    if (this.options.racePaid) {
      attempted.push(...pagos.map(provider => provider.key));
      const pago = await this.race(platform, profileUrl, pagos, this.options.fastTimeoutMs);
      if (pago !== null) return { followers: pago };
    } else {
      for (const provider of pagos) {
        attempted.push(provider.key);
        try {
          const started = await provider.start(platform, profileUrl);
          if ('followers' in started) {
            this.note(provider.key, platform, 'ready');
            return started;
          }
          this.note(provider.key, platform, 'failed');
        } catch { this.note(provider.key, platform, 'failed'); }
      }
    }

    // 3. O snapshot, que responde mais tarde.
    let last: unknown = new SocialProviderError('PROVIDER_UNAVAILABLE');
    for (const provider of snapshots) {
      try {
        const started = await provider.start(platform, profileUrl);
        if ('followers' in started) {
          this.note(provider.key, platform, 'ready');
          return started;
        }
        this.note(provider.key, platform, 'pending');
        return { snapshotId: this.snapshot(provider, started.snapshotId, attempted) };
      } catch (error) {
        this.note(provider.key, platform, 'failed');
        attempted.push(provider.key);
        last = error;
      }
    }
    throw last;
  }

  async poll(platform: SocialPlatform, snapshotId: string, handle: string): Promise<LookupResult> {
    const route = this.route(snapshotId);
    const key = route.key;
    const owner = key ? this.providers.find(provider => provider.key === key) : null;
    // Um snapshot sem dono conhecido — configuração mudada entre pedidos — não é
    // uma falha do utilizador: recomeça-se noutro fornecedor.
    if (!owner) return this.restart(platform, handle, route.attempted);

    const result = await owner.poll(platform, route.raw, handle);
    if (result.status !== 'FAILED') {
      this.note(owner.key, platform, result.status === 'READY' ? 'ready' : 'pending');
      return result;
    }

    this.note(owner.key, platform, 'failed');
    // Quem falhou não repete. Se não houver mais ninguém, fica a falha original.
    const retry = await this.restart(platform, handle, [...route.attempted, owner.key]);
    return retry.status === 'FAILED' ? result : retry;
  }

  /**
   * Recomeça no fornecedor seguinte. Se ele for assíncrono, o novo snapshot vai
   * no resultado para o caso de uso o guardar em todas as cópias da consulta.
   */
  private async restart(platform: SocialPlatform, handle: string, skip: string[]): Promise<LookupResult> {
    const profileUrl = socialProfileUrl(platform, handle);
    for (const provider of this.candidates(platform, skip)) {
      try {
        const started = await provider.start(platform, profileUrl);
        if ('followers' in started) {
          this.note(provider.key, platform, 'ready');
          return { status: 'READY', followers: started.followers };
        }
        this.note(provider.key, platform, 'pending');
        return { status: 'PENDING', snapshotId: this.snapshot(provider, started.snapshotId, skip) };
      } catch {
        this.note(provider.key, platform, 'failed');
      }
    }
    return { status: 'FAILED', errorCode: 'PROVIDER_UNAVAILABLE' };
  }
}
