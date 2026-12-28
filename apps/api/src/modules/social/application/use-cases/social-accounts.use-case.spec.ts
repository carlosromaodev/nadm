import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LookupStart } from '../ports/social-metrics.gateway';
import { BusinessRuleError, ResourceNotFoundError } from '@/core/errors/domain-error';
import { makeTestContext } from '@/shared/testing/test-context';
import { SocialAccountsRepository } from '../ports/social-accounts.repository';
import { FakeSocialMetricsGateway } from '../../infra/fake-social-metrics.gateway';
import type { SocialAccount } from '../../domain/social-account';
import { FOLLOWER_COUNT_CACHE_TTL_MS, LOOKUP_TIMEOUT_MS, POLL_COOLDOWN_MS, normalizeSocialHandle, socialProfileUrl } from '../../domain/social-account';
import { DisconnectSocialAccountUseCase, FOLLOWER_COUNT_REFRESH_COOLDOWN_MS, GetSocialCapabilitiesUseCase, ListSocialAccountsUseCase, PollSocialLookupUseCase, RequestSocialLookupUseCase } from './social-accounts.use-case';
import { SocialProviderError } from '../ports/social-metrics.gateway';
import { presentSocialAccount, socialLookupSchema } from '../../http/social-accounts.controller';

class MemoryAccounts extends SocialAccountsRepository {
  rows = new Map<string, SocialAccount>();
  async lockProfile() {}
  async lockUser() {}
  async listByUser(userId: string) { return [...this.rows.values()].filter(account => account.userId === userId).map(account => ({ ...account })); }
  async list(profileId: string) { return [...this.rows.values()].filter(account => account.profileId === profileId).map(account => ({ ...account })); }
  async findRecentReady(platform: SocialAccount['platform'], handle: string, collectedAfter: Date) {
    return [...this.rows.values()].filter(account => account.platform === platform && account.handle === handle && account.status === 'READY' &&
      account.followers !== null && account.collectedAt !== null && account.collectedAt >= collectedAfter)
      .sort((a, b) => b.collectedAt!.getTime() - a.collectedAt!.getTime())[0] ?? null;
  }
  async save(account: SocialAccount) { this.rows.set(account.id, { ...account }); }
  async complete(id: string, requestId: string, patch: Partial<SocialAccount>) {
    const account = this.rows.get(id);
    if (account?.requestId === requestId && account.status === 'PENDING') this.rows.set(id, { ...account, ...patch });
  }
  // A reserva partilhada é serializada pelo Postgres em produção; em memória há
  // um só fio de execução, e por isso o bloqueio não tem trabalho a fazer.
  async lockLookup() {}
  async findPending(platform: SocialAccount['platform'], handle: string, requestedAfter: Date) {
    return [...this.rows.values()].find(account => account.platform === platform && account.handle === handle &&
      account.status === 'PENDING' && !!account.requestId && !!account.requestedAt && account.requestedAt >= requestedAfter) ?? null;
  }
  /** Conclui **todas** as cópias da mesma recolha; um @ trocado deixa de ser cópia. */
  async completeShared(platform: SocialAccount['platform'], handle: string, requestId: string, patch: Partial<SocialAccount>) {
    for (const [id, account] of this.rows) {
      if (account.platform === platform && account.handle === handle && account.requestId === requestId && account.status === 'PENDING') {
        this.rows.set(id, { ...account, ...patch });
      }
    }
  }
  async claimPendingPoll(input: {
    eligibleBefore: Date;
    leaseUntil: Date;
    lookup?: { platform: SocialAccount['platform']; handle: string; requestId: string };
  }) {
    const elegivel = (account: SocialAccount) => account.status === 'PENDING' && !!account.snapshotId && !!account.requestId &&
      (!account.polledAt || account.polledAt <= input.eligibleBefore) &&
      (!input.lookup || (account.platform === input.lookup.platform && account.handle === input.lookup.handle && account.requestId === input.lookup.requestId));
    const alvo = [...this.rows.values()].find(elegivel);
    if (!alvo) return null;
    // A lease marca todas as cópias, para dois pedidos não polirem o mesmo snapshot.
    for (const [id, account] of this.rows) {
      if (account.platform === alvo.platform && account.handle === alvo.handle && account.requestId === alvo.requestId) {
        this.rows.set(id, { ...account, polledAt: input.leaseUntil });
      }
    }
    return { ...alvo };
  }
  async expirePending(requestedBefore: Date) {
    let contadas = 0;
    for (const [id, account] of this.rows) {
      if (account.status === 'PENDING' && account.requestedAt && account.requestedAt < requestedBefore) {
        this.rows.set(id, { ...account, status: 'FAILED', errorCode: 'LOOKUP_TIMEOUT', snapshotId: null });
        contadas += 1;
      }
    }
    return contadas;
  }
}
describe('redes sociais (RN-120/121)', () => {
  let ctx: ReturnType<typeof makeTestContext>, accounts: MemoryAccounts, gateway: FakeSocialMetricsGateway;
  let request: RequestSocialLookupUseCase, poll: PollSocialLookupUseCase, remove: DisconnectSocialAccountUseCase, list: ListSocialAccountsUseCase;
  beforeEach(() => {
    ctx = makeTestContext(); ctx.seedCreator({ id: 'creator', handle: 'criador' });
    accounts = new MemoryAccounts(); gateway = new FakeSocialMetricsGateway({ instagram: 123456n, tiktok: 0n, facebook: 999n });
    request = new RequestSocialLookupUseCase(ctx.transactions, ctx.profiles, accounts, gateway, ctx.ids, ctx.clock, ctx.users);
    poll = new PollSocialLookupUseCase(ctx.transactions, accounts, gateway, ctx.clock, ctx.users);
    remove = new DisconnectSocialAccountUseCase(ctx.transactions, accounts, ctx.users);
    list = new ListSocialAccountsUseCase(ctx.profiles, accounts, gateway, ctx.users);
  });
  it.each(['instagram', 'tiktok', 'facebook'] as const)('consulta %s pelo @, guarda resultado e não inicia outro trigger ao acompanhar', async platform => {
    const pending = await request.execute('creator', platform, ' @Meu.Nome ');
    expect(pending).toMatchObject({ handle: 'meu.nome', status: 'PENDING', followers: null });
    const completed = await poll.execute('creator', platform);
    expect(completed).toMatchObject({ status: 'READY', followers: platform === 'instagram' ? 123456n : platform === 'tiktok' ? 0n : 999n });
    expect(completed.collectedAt).toEqual(ctx.clock.now());
    expect(gateway.calls).toEqual([socialProfileUrl(platform, 'meu.nome')]);
    expect(await poll.execute('creator', platform)).toEqual(completed);
  });
  it('não duplica o pedido enquanto a consulta da mesma conta está a correr', async () => {
    const pending = await request.execute('creator', 'instagram', '@criador');
    expect(await request.execute('creator', 'instagram', 'criador')).toEqual(pending);
    expect(gateway.calls).toHaveLength(1);
  });
  it('protege cliques repetidos, mas volta a medir a própria conta após cinco minutos', async () => {
    await request.execute('creator', 'instagram', 'criador');
    const primeira = await poll.execute('creator', 'instagram');
    expect(primeira.status).toBe('READY');

    // Sem avançar o relógio: a segunda consulta não repete uma recolha paga.
    const segunda = await request.execute('creator', 'instagram', 'criador');
    expect(segunda).toMatchObject({ status: 'READY', handle: 'criador', followers: primeira.followers, collectedAt: primeira.collectedAt });
    expect(gateway.calls).toHaveLength(1);

    ctx.clock.advanceMs(FOLLOWER_COUNT_REFRESH_COOLDOWN_MS + 1);
    expect(await request.execute('creator', 'instagram', 'criador')).toMatchObject({ status: 'PENDING' });
    expect(gateway.calls).toHaveLength(2);
  });
  it('partilha apenas a contagem READY recente do mesmo @ entre utilizadores', async () => {
    await request.execute('creator', 'instagram', 'criador');
    const primeira = await poll.execute('creator', 'instagram');
    ctx.seedUser({ id: 'other-creator', phone: '+244923333333', displayName: 'Outra criadora' });
    const otherRequest = new RequestSocialLookupUseCase(ctx.transactions, ctx.profiles, accounts, gateway, ctx.ids, ctx.clock, ctx.users);

    const cached = await otherRequest.execute('other-creator', 'instagram', 'criador');
    expect(cached).toMatchObject({ userId: 'other-creator', profileId: null, status: 'READY', followers: primeira.followers, collectedAt: primeira.collectedAt });
    expect(cached.id).not.toBe(primeira.id);
    expect(cached.requestId).toBeNull();
    expect(gateway.calls).toHaveLength(1);
  });
  it('não cruza cache entre redes, @ diferentes, resultados falhados ou expirados', async () => {
    const collectedAt = ctx.clock.now();
    accounts.rows.set('failed', {
      id: 'failed', profileId: null, userId: 'failed-owner', platform: 'instagram', handle: 'falhado',
      profileUrl: socialProfileUrl('instagram', 'falhado'), status: 'FAILED', followers: 900n, collectedAt,
      requestedAt: collectedAt, polledAt: null, requestId: null, snapshotId: null, errorCode: 'COUNT_UNAVAILABLE',
    });
    accounts.rows.set('expired', {
      id: 'expired', profileId: null, userId: 'expired-owner', platform: 'instagram', handle: 'antigo',
      profileUrl: socialProfileUrl('instagram', 'antigo'), status: 'READY', followers: 800n,
      collectedAt: new Date(collectedAt.getTime() - FOLLOWER_COUNT_CACHE_TTL_MS - 1),
      requestedAt: collectedAt, polledAt: null, requestId: null, snapshotId: null, errorCode: null,
    });
    accounts.rows.set('other-platform', {
      id: 'other-platform', profileId: null, userId: 'tiktok-owner', platform: 'tiktok', handle: 'igual',
      profileUrl: socialProfileUrl('tiktok', 'igual'), status: 'READY', followers: 700n, collectedAt,
      requestedAt: collectedAt, polledAt: null, requestId: null, snapshotId: null, errorCode: null,
    });
    // Nenhum destes serve de cache: um falhou, outro é de outra rede, e o
    // terceiro é velho de mais para valer por si. Os três abrem recolha nova.
    for (const [userId, handle] of [['cache-user-1', 'falhado'], ['cache-user-3', 'igual']] as const) {
      ctx.seedUser({ id: userId, phone: `+24492333333${userId.at(-1)}` });
      const ownRequest = new RequestSocialLookupUseCase(ctx.transactions, ctx.profiles, accounts, gateway, ctx.ids, ctx.clock, ctx.users);
      expect(await ownRequest.execute(userId, 'instagram', handle)).toMatchObject({ status: 'PENDING', followers: null });
    }
    // Entre as 24 horas e os sete dias, a medição antiga fica à vista enquanto a
    // recolha nova corre: é melhor um número datado do que um ecrã vazio.
    ctx.seedUser({ id: 'cache-user-2', phone: '+244923333332' });
    const comAntigo = new RequestSocialLookupUseCase(ctx.transactions, ctx.profiles, accounts, gateway, ctx.ids, ctx.clock, ctx.users);
    expect(await comAntigo.execute('cache-user-2', 'instagram', 'antigo')).toMatchObject({ status: 'PENDING', followers: 800n });
    expect(gateway.calls).toHaveLength(3);
  });
  it('trocar ou remover o @ consulta logo, e remover apaga o que era público', async () => {
    await request.execute('creator', 'instagram', 'criador');
    await poll.execute('creator', 'instagram');

    expect(await request.execute('creator', 'instagram', 'outro')).toMatchObject({ handle: 'outro', status: 'PENDING', followers: null });
    await remove.execute('creator', 'instagram');
    expect((await list.execute({ handle: 'criador' })).accounts).toEqual([]);
    expect(await request.execute('creator', 'instagram', 'outro')).toMatchObject({ handle: 'outro', status: 'PENDING' });
    expect(gateway.calls).toHaveLength(3);
  });
  it('preserva a contagem antiga na falha de actualização da mesma conta', async () => {
    await request.execute('creator', 'instagram', 'criador'); await poll.execute('creator', 'instagram');
    ctx.clock.advanceMs(FOLLOWER_COUNT_CACHE_TTL_MS + 1);
    vi.spyOn(gateway, 'start').mockRejectedValue(new Error('external secret'));
    const result = await request.execute('creator', 'instagram', 'criador');
    expect(result).toMatchObject({ status: 'FAILED', followers: 123456n, errorCode: 'PROVIDER_UNAVAILABLE' });
    expect(JSON.stringify(presentSocialAccount(result, true))).not.toContain('external secret');
  });
  it('limita polls a cinco segundos e falha após dois minutos sem criar outro snapshot', async () => {
    await request.execute('creator', 'instagram', 'criador');
    const tracking = vi.spyOn(gateway, 'poll').mockResolvedValue({ status: 'PENDING' });
    await poll.execute('creator', 'instagram'); await poll.execute('creator', 'instagram');
    expect(tracking).toHaveBeenCalledTimes(1);
    ctx.clock.advanceMs(POLL_COOLDOWN_MS - 1); await poll.execute('creator', 'instagram'); expect(tracking).toHaveBeenCalledTimes(1);
    ctx.clock.advanceMs(1); await poll.execute('creator', 'instagram'); expect(tracking).toHaveBeenCalledTimes(2);
    ctx.clock.advanceMs(LOOKUP_TIMEOUT_MS); expect(await poll.execute('creator', 'instagram')).toMatchObject({ status: 'FAILED', errorCode: 'LOOKUP_TIMEOUT' });
    expect(gateway.calls).toHaveLength(1);
  });
  it('retém snapshot em erro temporário para poder acompanhar sem nova cobrança', async () => {
    await request.execute('creator', 'instagram', 'criador');
    vi.spyOn(gateway, 'poll').mockRejectedValueOnce(new Error('timeout'));
    expect(await poll.execute('creator', 'instagram')).toMatchObject({ status: 'PENDING', snapshotId: 'fake_instagram' });
    ctx.clock.advanceMs(POLL_COOLDOWN_MS); expect((await poll.execute('creator', 'instagram')).status).toBe('READY');
  });
  it('resposta atrasada não religa uma rede removida', async () => {
    let finish!: (value: LookupStart) => void;
    vi.spyOn(gateway, 'start').mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const quickRequest = new RequestSocialLookupUseCase(
      ctx.transactions, ctx.profiles, accounts, gateway, ctx.ids, ctx.clock, ctx.users,
      { get: () => 10 } as never,
    );
    const work = quickRequest.execute('creator', 'instagram', 'criador');
    await vi.waitFor(() => expect(finish).toBeDefined());
    expect(await work).toMatchObject({ status: 'PENDING', followers: null });
    await remove.execute('creator', 'instagram');
    finish({ snapshotId: 'fake_late' });
    await vi.waitFor(async () => expect((await list.execute({ actorUserId: 'creator' })).accounts[0])
      .toMatchObject({ status: 'DISCONNECTED', snapshotId: null, followers: null }));
  });
  it('devolve PENDING no orçamento do cliente e conclui o mesmo pedido em background', async () => {
    let finish!: (value: LookupStart) => void;
    const start = vi.spyOn(gateway, 'start').mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const quickRequest = new RequestSocialLookupUseCase(
      ctx.transactions, ctx.profiles, accounts, gateway, ctx.ids, ctx.clock, ctx.users,
      { get: () => 10 } as never,
    );

    const pending = await quickRequest.execute('creator', 'instagram', 'criador');
    expect(pending).toMatchObject({ status: 'PENDING', followers: null });
    expect(start).toHaveBeenCalledTimes(1);

    finish({ followers: 48200n });
    await vi.waitFor(async () => expect((await list.execute({ actorUserId: 'creator' })).accounts[0])
      .toMatchObject({ status: 'READY', followers: 48200n }));
    expect(start).toHaveBeenCalledTimes(1);
  });
  it('recusa outro utilizador e perfis públicos ocultos', async () => {
    await expect(request.execute('outsider', 'instagram', 'criador')).rejects.toThrow(ResourceNotFoundError);
    await expect(poll.execute('outsider', 'instagram')).rejects.toThrow(ResourceNotFoundError);
    await expect(remove.execute('outsider', 'instagram')).rejects.toThrow(ResourceNotFoundError);
    await expect(list.execute({ actorUserId: 'outsider' })).rejects.toThrow(ResourceNotFoundError);
    const profile = (await ctx.profiles.findByUserId('creator'))!;
    await ctx.profiles.update(profile.id, { settings: { publicVisible: false } });
    await expect(list.execute({ handle: 'criador' })).rejects.toThrow(ResourceNotFoundError);
    expect(gateway.calls).toEqual([]);
  });
  it('sem fornecedor para a rede, liga o perfil e diz que não há contagem', async () => {
    const unavailable = new FakeSocialMetricsGateway();
    const useCase = new RequestSocialLookupUseCase(ctx.transactions, ctx.profiles, accounts, unavailable, ctx.ids, ctx.clock, ctx.users);

    // Ligar a rede e ter quem conte a rede são coisas diferentes: a ligação
    // fica, a contagem diz porque falta. Nenhuma chamada paga acontece.
    const account = await useCase.execute('creator', 'instagram', 'criador');
    expect(account).toMatchObject({ handle: 'criador', status: 'FAILED', errorCode: 'NOT_CONFIGURED', followers: null, requestId: null });
    expect(unavailable.calls).toEqual([]);
  });
  it('expõe só a disponibilidade antes do registo, sem utilizador, configuração ou chamadas pagas', () => {
    // A interface precisa de saber **que redes** têm quem as conte, para não
    // prometer um número numa rede que ninguém sabe ler.
    expect(new GetSocialCapabilitiesUseCase(new FakeSocialMetricsGateway()).execute())
      .toEqual({ available: false, supportedPlatforms: [] });
    expect(new GetSocialCapabilitiesUseCase(gateway).execute())
      .toEqual({ available: true, supportedPlatforms: ['instagram', 'tiktok', 'facebook'] });
    expect(gateway.calls).toEqual([]);
  });
  it('diz também no editor que redes têm um fornecedor configurado', async () => {
    expect(await list.execute({ actorUserId: 'creator' })).toMatchObject({
      available: true, supportedPlatforms: ['instagram', 'tiktok', 'facebook'],
    });
    expect(gateway.calls).toEqual([]);
  });
  it('distingue credenciais recusadas e não repete polls impossíveis', async () => {
    await request.execute('creator', 'instagram', 'criador');
    const tracking = vi.spyOn(gateway, 'poll').mockRejectedValue(new SocialProviderError('PROVIDER_AUTH'));
    expect(await poll.execute('creator', 'instagram')).toMatchObject({ status: 'FAILED', errorCode: 'PROVIDER_AUTH', snapshotId: null });
    ctx.clock.advanceMs(POLL_COOLDOWN_MS); await poll.execute('creator', 'instagram');
    expect(tracking).toHaveBeenCalledTimes(1); expect(gateway.calls).toHaveLength(1);
  });
  it('preserva snapshot no limite temporário do fornecedor e permite acompanhamento sem novo trigger', async () => {
    await request.execute('creator', 'instagram', 'criador');
    vi.spyOn(gateway, 'poll').mockRejectedValueOnce(new SocialProviderError('PROVIDER_RATE_LIMIT'));
    expect(await poll.execute('creator', 'instagram')).toMatchObject({ status: 'PENDING', errorCode: 'PROVIDER_RATE_LIMIT', snapshotId: 'fake_instagram' });
    ctx.clock.advanceMs(POLL_COOLDOWN_MS);
    expect(await poll.execute('creator', 'instagram')).toMatchObject({ status: 'READY', followers: 123456n, errorCode: null });
    expect(gateway.calls).toHaveLength(1);
  });
  it('não revela snapshots, ids internos ou erros na leitura pública nem aceita contagens do cliente', async () => {
    const pending = await request.execute('creator', 'instagram', 'criador');
    expect(presentSocialAccount(pending)).not.toHaveProperty('snapshotId');
    expect(presentSocialAccount(pending)).not.toHaveProperty('requestId');
    expect(presentSocialAccount(pending)).not.toHaveProperty('errorCode');
    expect(socialLookupSchema.safeParse({ handle: 'criador', followers: 999999, userId: 'outsider' }).success).toBe(false);
    expect(normalizeSocialHandle('instagram', '@Teu.Nome')).toBe('teu.nome');
    for (const handle of ['https://evil.test', '../internal', 'a b', '@@other', 'a..b', 'name.'])
      expect(() => normalizeSocialHandle('instagram', handle)).toThrow(BusinessRuleError);
    expect(normalizeSocialHandle('facebook', 'NASA')).toBe('nasa');
    expect(() => normalizeSocialHandle('facebook', 'groups')).toThrow(BusinessRuleError);
  });
  it('consulta os seguidores durante o registo, antes de criar ou publicar um perfil', async () => {
    ctx.seedUser({ id: 'new-creator', phone: '+244923333333', displayName: 'Nova criadora' });
    const pending = await request.execute('new-creator', 'instagram', '@novo.perfil');
    expect(pending).toMatchObject({ profileId: null, userId: 'new-creator', status: 'PENDING' });
    expect((await poll.execute('new-creator', 'instagram')).followers).toBe(123456n);
    expect((await list.execute({ actorUserId: 'new-creator' })).accounts).toHaveLength(1);
    await expect(list.execute({ handle: 'novo.perfil' })).rejects.toThrow(ResourceNotFoundError);
    expect(gateway.calls).toHaveLength(1);
  });
});
