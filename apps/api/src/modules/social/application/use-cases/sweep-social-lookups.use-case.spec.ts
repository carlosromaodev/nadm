import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeTestContext } from '@/shared/testing/test-context';
import { SocialAccountsRepository } from '../ports/social-accounts.repository';
import { SocialMetricsGateway, SocialProviderError, type LookupResult, type LookupStart } from '../ports/social-metrics.gateway';
import { LOOKUP_TIMEOUT_MS, POLL_COOLDOWN_MS, type SocialAccount, type SocialPlatform } from '../../domain/social-account';
import { SweepSocialLookupsUseCase } from './sweep-social-lookups.use-case';

/** O mínimo que o varrimento toca: reclamar, concluir e expirar. */
class Repo extends SocialAccountsRepository {
  rows: SocialAccount[] = [];
  leases: Date[] = [];
  async lockProfile() {}
  async lockUser() {}
  async lockLookup() {}
  async listByUser() { return []; }
  async list() { return []; }
  async findPending() { return null; }
  async findRecentReady() { return null; }
  async save() {}
  async complete() {}
  async completeShared(platform: SocialPlatform, handle: string, requestId: string, patch: Partial<SocialAccount>) {
    this.rows = this.rows.map(row => row.platform === platform && row.handle === handle && row.requestId === requestId
      ? { ...row, ...patch } : row);
  }
  async claimPendingPoll(input: { eligibleBefore: Date; leaseUntil: Date }) {
    const alvo = this.rows.find(row => row.status === 'PENDING' && !!row.snapshotId &&
      (!row.polledAt || row.polledAt <= input.eligibleBefore));
    if (!alvo) return null;
    this.leases.push(input.leaseUntil);
    this.rows = this.rows.map(row => row === alvo ? { ...row, polledAt: input.leaseUntil } : row);
    return { ...alvo };
  }
  async expirePending(requestedBefore: Date) {
    const velhas = this.rows.filter(row => row.status === 'PENDING' && row.requestedAt && row.requestedAt < requestedBefore);
    this.rows = this.rows.map(row => velhas.includes(row) ? { ...row, status: 'FAILED' as const, errorCode: 'LOOKUP_TIMEOUT' } : row);
    return velhas.length;
  }
}

class Gateway extends SocialMetricsGateway {
  readonly available = true;
  readonly key = 'brightdata';
  polls = 0;
  constructor(private readonly result: LookupResult | 'throw') { super(); }
  async start(): Promise<LookupStart> { throw new SocialProviderError('PROVIDER_UNAVAILABLE'); }
  async poll(): Promise<LookupResult> {
    this.polls += 1;
    if (this.result === 'throw') throw new SocialProviderError('PROVIDER_UNAVAILABLE');
    return this.result;
  }
}

/** O relógio de teste arranca sempre nesta data. */
const AGORA = new Date('2026-09-17T09:00:00.000Z');

const pendente = (overrides: Partial<SocialAccount> = {}): SocialAccount => ({
  id: 'a', profileId: null, userId: 'creator', platform: 'instagram', handle: 'criador',
  profileUrl: 'https://www.instagram.com/criador/', status: 'PENDING', followers: null, collectedAt: null,
  requestedAt: new Date(AGORA.getTime() - 30_000), polledAt: null, requestId: 'r1', snapshotId: 's_1',
  errorCode: null, ...overrides,
});

describe('varrimento das consultas sociais', () => {
  let ctx: ReturnType<typeof makeTestContext>, repo: Repo;
  beforeEach(() => { ctx = makeTestContext(); repo = new Repo(); });

  it('termina no servidor uma consulta que ninguém está a ver', async () => {
    repo.rows = [pendente()];
    const gateway = new Gateway({ status: 'READY', followers: 48200n });

    expect(await new SweepSocialLookupsUseCase(repo, gateway, ctx.clock).execute()).toMatchObject({ polled: 1 });
    expect(repo.rows[0]).toMatchObject({ status: 'READY', followers: 48200n, snapshotId: null });
  });
  it('não abre recolhas novas — só acompanha as que já foram pagas', async () => {
    repo.rows = [pendente()];
    const gateway = new Gateway({ status: 'PENDING' });
    const abrir = vi.spyOn(gateway, 'start');

    await new SweepSocialLookupsUseCase(repo, gateway, ctx.clock).execute();
    expect(abrir).not.toHaveBeenCalled();
  });
  it('respeita o intervalo entre acompanhamentos da mesma recolha', async () => {
    repo.rows = [pendente({ polledAt: new Date(ctx.clock.now().getTime() - POLL_COOLDOWN_MS + 1) })];
    const gateway = new Gateway({ status: 'READY', followers: 1n });

    expect(await new SweepSocialLookupsUseCase(repo, gateway, ctx.clock).execute()).toMatchObject({ polled: 0 });
    expect(gateway.polls).toBe(0);
  });
  it('marca uma lease, para o telefone e o servidor não polirem o mesmo snapshot', async () => {
    repo.rows = [pendente()];
    await new SweepSocialLookupsUseCase(repo, new Gateway({ status: 'PENDING' }), ctx.clock).execute();
    expect(repo.leases[0].getTime()).toBeGreaterThan(ctx.clock.now().getTime());
  });
  it('expira o que ficou pendente para lá do limite, e não o deixa a prender o @', async () => {
    repo.rows = [pendente({ requestedAt: new Date(ctx.clock.now().getTime() - LOOKUP_TIMEOUT_MS - 1), snapshotId: null })];

    expect(await new SweepSocialLookupsUseCase(repo, new Gateway({ status: 'PENDING' }), ctx.clock).execute())
      .toMatchObject({ expired: 1, polled: 0 });
    expect(repo.rows[0]).toMatchObject({ status: 'FAILED', errorCode: 'LOOKUP_TIMEOUT' });
  });
  it('trata várias recolhas na mesma passagem, com um tecto', async () => {
    repo.rows = [pendente({ id: 'a', handle: 'um', requestId: 'r1' }), pendente({ id: 'b', handle: 'dois', requestId: 'r2' })];
    const gateway = new Gateway({ status: 'READY', followers: 5n });

    expect(await new SweepSocialLookupsUseCase(repo, gateway, ctx.clock).execute()).toMatchObject({ polled: 2 });
    expect(await new SweepSocialLookupsUseCase(repo, gateway, ctx.clock).execute(1)).toMatchObject({ polled: 0 });
  });
  it('uma falha do fornecedor não interrompe a passagem toda', async () => {
    repo.rows = [pendente()];
    const gateway = new Gateway('throw');

    await expect(new SweepSocialLookupsUseCase(repo, gateway, ctx.clock).execute()).resolves.toMatchObject({ polled: 1 });
    expect(repo.rows[0].errorCode).toBe('PROVIDER_UNAVAILABLE');
  });
});
