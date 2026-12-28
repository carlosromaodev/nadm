import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Clock } from '@/core/clock/clock';
import type { Env } from '@/core/config/env';
import { ResourceNotFoundError } from '@/core/errors/domain-error';
import { ProfilesRepository } from '@/modules/profiles/application/ports/profiles.repository';
import { UsersRepository } from '@/modules/identity/application/ports/identity.repository';
import { isPublished } from '@/modules/profiles/domain/profile';
import { IdGenerator } from '@/shared/application/ports/id-generator';
import { TransactionRunner } from '@/shared/application/transaction';
import { SocialAccountsRepository } from '../ports/social-accounts.repository';
import { SocialMetricsGateway, SocialProviderError } from '../ports/social-metrics.gateway';
import { FOLLOWER_COUNT_CACHE_TTL_MS, LOOKUP_TIMEOUT_MS, POLL_COOLDOWN_MS, SOCIAL_PLATFORMS, normalizeSocialHandle, socialProfileUrl, type SocialAccount, type SocialPlatform } from '../../domain/social-account';

/** Uma medicao antiga ainda e melhor do que bloquear o registo sem numero. */
export const STALE_FOLLOWER_COUNT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Evita spam sem transformar o botão «Actualizar» numa devolução da cache de ontem. */
export const FOLLOWER_COUNT_REFRESH_COOLDOWN_MS = 5 * 60 * 1000;
/** Maior do que o pior poll/fallback configurado hoje; recupera sozinho se o processo morrer. */
export const SOCIAL_POLL_LEASE_MS = 3 * 60 * 1000;
const DEFAULT_RESPONSE_BUDGET_MS = 2_500;

@Injectable()
export class GetSocialCapabilitiesUseCase {
  constructor(private readonly gateway: SocialMetricsGateway) {}
  execute() {
    const supportedPlatforms = SOCIAL_PLATFORMS.filter(platform => this.gateway.supports(platform));
    return { available: supportedPlatforms.length > 0, supportedPlatforms };
  }
}

@Injectable()
export class ListSocialAccountsUseCase {
  constructor(private readonly profiles: ProfilesRepository, private readonly accounts: SocialAccountsRepository, private readonly gateway: SocialMetricsGateway, private readonly users: UsersRepository) {}
  async execute(input: { actorUserId: string } | { handle: string }) {
    const mine = 'actorUserId' in input;
    if (mine) {
      const user = await this.users.findById(input.actorUserId);
      if (!user || user.status !== 'ACTIVE') throw new ResourceNotFoundError('Utilizador', 'me');
      return {
        accounts: await this.accounts.listByUser(input.actorUserId),
        available: this.gateway.available,
        supportedPlatforms: SOCIAL_PLATFORMS.filter(platform => this.gateway.supports(platform)),
      };
    }
    const profile = await this.profiles.findByHandle(input.handle);
    if (!profile || !isPublished(profile)) throw new ResourceNotFoundError('Perfil', 'me');
    const accounts = await this.accounts.list(profile.id);
    return {
      accounts: accounts.filter(account => account.status !== 'DISCONNECTED'),
      available: undefined,
      supportedPlatforms: undefined,
    };
  }
}

@Injectable()
export class RequestSocialLookupUseCase {
  constructor(private readonly transactions: TransactionRunner, private readonly profiles: ProfilesRepository,
    private readonly accounts: SocialAccountsRepository, private readonly gateway: SocialMetricsGateway,
    private readonly ids: IdGenerator, private readonly clock: Clock, private readonly users: UsersRepository,
    private readonly config?: ConfigService<Env, true>) {}

  /**
   * A chamada externa continua depois do teto de UX, mas esta promessa absorve
   * sempre o resultado. Assim o POST pode devolver PENDING sem abrir outra
   * recolha, e o mesmo trabalho conclui todas as cópias na base quando acabar.
   */
  private async startAndSettle(platform: SocialPlatform, handle: string, account: SocialAccount): Promise<void> {
    try {
      const started = await this.gateway.start(platform, account.profileUrl!);
      if ('followers' in started) {
        await this.accounts.completeShared(platform, handle, account.requestId!, {
          status: 'READY', followers: started.followers, collectedAt: this.clock.now(),
          snapshotId: null, errorCode: null,
        });
      } else {
        await this.accounts.completeShared(platform, handle, account.requestId!, { snapshotId: started.snapshotId });
      }
    } catch (error) {
      // Não expõe o erro/URL/token nem repete um trigger possivelmente cobrado.
      await this.accounts.completeShared(platform, handle, account.requestId!, {
        status: 'FAILED', errorCode: error instanceof SocialProviderError ? error.code : 'PROVIDER_UNAVAILABLE', snapshotId: null,
      });
    }
  }

  private async waitForClientBudget(work: Promise<void>): Promise<void> {
    const budgetMs = this.config?.get('SOCIAL_LOOKUP_RESPONSE_BUDGET_MS', { infer: true }) ?? DEFAULT_RESPONSE_BUDGET_MS;
    let timer: NodeJS.Timeout | undefined;
    const budget = new Promise<void>(resolve => {
      timer = setTimeout(resolve, budgetMs);
    });
    await Promise.race([work, budget]);
    if (timer) clearTimeout(timer);
  }

  async execute(actorUserId: string, platform: SocialPlatform, inputHandle: string): Promise<SocialAccount> {
    const handle = normalizeSocialHandle(platform, inputHandle);
    const profile = await this.profiles.findByUserId(actorUserId);
    const user = await this.users.findById(actorUserId);
    if (!user || user.status !== 'ACTIVE') throw new ResourceNotFoundError('Utilizador', 'me');
    const now = this.clock.now();
    const reservation = await this.transactions.run(async tx => {
      await this.accounts.lockUser(actorUserId, tx);
      await this.accounts.lockLookup(platform, handle, tx);
      const previous = (await this.accounts.listByUser(actorUserId, tx)).find(account => account.platform === platform);
      const samePrevious = previous?.handle === handle ? previous : null;
      if (!this.gateway.supports(platform)) {
        const account: SocialAccount = {
          id: previous?.id ?? this.ids.next(), profileId: profile?.id ?? null, userId: actorUserId, platform, handle,
          profileUrl: socialProfileUrl(platform, handle), status: 'FAILED', followers: samePrevious?.followers ?? null,
          collectedAt: samePrevious?.collectedAt ?? null, requestedAt: now, polledAt: null,
          requestId: null, snapshotId: null, errorCode: 'NOT_CONFIGURED',
        };
        await this.accounts.save(account, tx);
        return { account, start: false };
      }
      // A reserva e publica: utilizadores diferentes partilham o mesmo trigger,
      // snapshot e requestId para o mesmo @ normalizado.
      const requestedAfter = new Date(now.getTime() - LOOKUP_TIMEOUT_MS);
      const pending = await this.accounts.findPending(platform, handle, requestedAfter, tx);
      // A contagem é pública e independente do utilizador NaDM. Reutilizar uma
      // medição exacta e recente do mesmo @ evita esperar (e pagar) pela mesma
      // recolha durante outro registo. Nunca copia identidade, perfil ou estado.
      const ownFresh = samePrevious?.status === 'READY' && samePrevious.followers !== null && samePrevious.collectedAt &&
        samePrevious.collectedAt >= new Date(now.getTime() - FOLLOWER_COUNT_REFRESH_COOLDOWN_MS)
        ? samePrevious
        : null;
      // Uma conta nova pode aproveitar a cache pública de 24 h. Quem já tem a
      // conta ligada está a pedir uma actualização explícita: depois de cinco
      // minutos mede outra vez, em vez de chamar «Actualizar» a devolver ontem.
      const sharedCached = pending || samePrevious ? null : await this.accounts.findRecentReady(platform, handle,
        new Date(now.getTime() - FOLLOWER_COUNT_CACHE_TTL_MS), tx);
      const cached = pending ? null : ownFresh ?? sharedCached;
      // Entre 24 horas e sete dias, a ligacao mostra a ultima medicao enquanto
      // uma unica recolha partilhada a actualiza em segundo plano.
      const stale = pending || cached ? null : await this.accounts.findRecentReady(platform, handle,
        new Date(now.getTime() - STALE_FOLLOWER_COUNT_TTL_MS), tx);
      const source = pending ?? cached ?? stale ?? samePrevious;
      const ready = !!cached;
      const account: SocialAccount = {
        id: previous?.id ?? this.ids.next(), profileId: profile?.id ?? null, userId: actorUserId, platform, handle, profileUrl: socialProfileUrl(platform, handle),
        status: ready ? 'READY' : 'PENDING', followers: source?.followers ?? null,
        collectedAt: source?.collectedAt ?? null,
        requestedAt: pending?.requestedAt ?? now, polledAt: pending?.polledAt ?? null,
        requestId: ready ? null : pending?.requestId ?? this.ids.next(),
        snapshotId: ready ? null : pending?.snapshotId ?? null, errorCode: null,
      };
      await this.accounts.save(account, tx);
      return { account, start: !pending && !cached };
    });
    if (reservation.start) {
      const work = this.startAndSettle(platform, handle, reservation.account);
      await this.waitForClientBudget(work);
    }
    return (await this.accounts.listByUser(actorUserId)).find(account => account.platform === platform)!;
  }
}

@Injectable()
export class PollSocialLookupUseCase {
  constructor(private readonly transactions: TransactionRunner,
    private readonly accounts: SocialAccountsRepository, private readonly gateway: SocialMetricsGateway, private readonly clock: Clock, private readonly users: UsersRepository) {}
  async execute(actorUserId: string, platform: SocialPlatform): Promise<SocialAccount> {
    const user = await this.users.findById(actorUserId);
    if (!user || user.status !== 'ACTIVE') throw new ResourceNotFoundError('Utilizador', 'me');
    const now = this.clock.now();
    const account = await this.transactions.run(async tx => {
      await this.accounts.lockUser(actorUserId, tx);
      const account = (await this.accounts.listByUser(actorUserId, tx)).find(account => account.platform === platform);
      if (!account) throw new ResourceNotFoundError('Rede social', platform);
      return account;
    });
    if (account.status === 'PENDING' && account.handle && account.requestId) {
      if (account.requestedAt && now.getTime() - account.requestedAt.getTime() >= LOOKUP_TIMEOUT_MS) {
        await this.accounts.completeShared(platform, account.handle, account.requestId,
          { status: 'FAILED', errorCode: 'LOOKUP_TIMEOUT', snapshotId: null });
      } else if (account.snapshotId) {
        const claimed = await this.accounts.claimPendingPoll({
          eligibleBefore: new Date(now.getTime() - POLL_COOLDOWN_MS),
          leaseUntil: new Date(now.getTime() + SOCIAL_POLL_LEASE_MS),
          lookup: { platform, handle: account.handle, requestId: account.requestId },
        });
        if (claimed) await settleSharedSocialLookup(this.accounts, this.gateway, this.clock, claimed);
      }
    }
    return (await this.accounts.listByUser(actorUserId)).find(account => account.platform === platform)!;
  }
}

/** Resolve uma lease do browser ou do worker com a mesma semântica/CAS. */
export async function settleSharedSocialLookup(accounts: SocialAccountsRepository, gateway: SocialMetricsGateway,
  clock: Clock, account: SocialAccount): Promise<void> {
  if (!account.handle || !account.requestId || !account.snapshotId) return;
  try {
    const result = await gateway.poll(account.platform, account.snapshotId, account.handle);
    const finishedAt = clock.now();
    if (result.status === 'READY') {
      await accounts.completeShared(account.platform, account.handle, account.requestId, {
        status: 'READY', followers: result.followers, collectedAt: finishedAt,
        polledAt: finishedAt, errorCode: null, snapshotId: null,
      });
    } else if (result.status === 'FAILED') {
      await accounts.completeShared(account.platform, account.handle, account.requestId, {
        status: 'FAILED', errorCode: result.errorCode, polledAt: finishedAt, snapshotId: null,
      });
    } else {
      await accounts.completeShared(account.platform, account.handle, account.requestId, {
        polledAt: finishedAt, errorCode: null, ...(result.snapshotId ? { snapshotId: result.snapshotId } : {}),
      });
    }
  } catch (error) {
    // Uma falha temporária de GET mantém o snapshot; a lease é libertada e o
    // worker volta a tentar sem abrir outro trigger pago.
    const errorCode = error instanceof SocialProviderError ? error.code : 'PROVIDER_UNAVAILABLE';
    const terminal = ['PROVIDER_AUTH', 'INVALID_SNAPSHOT'].includes(errorCode);
    await accounts.completeShared(account.platform, account.handle, account.requestId, {
      errorCode, polledAt: clock.now(), ...(terminal ? { status: 'FAILED' as const, snapshotId: null } : {}),
    });
  }
}

@Injectable()
export class DisconnectSocialAccountUseCase {
  constructor(private readonly transactions: TransactionRunner, private readonly accounts: SocialAccountsRepository, private readonly users: UsersRepository) {}
  async execute(actorUserId: string, platform: SocialPlatform): Promise<void> {
    const user = await this.users.findById(actorUserId);
    if (!user || user.status !== 'ACTIVE') throw new ResourceNotFoundError('Utilizador', 'me');
    await this.transactions.run(async tx => {
      await this.accounts.lockUser(actorUserId, tx);
      const account = (await this.accounts.listByUser(actorUserId, tx)).find(account => account.platform === platform);
      if (account) await this.accounts.save({ ...account, status: 'DISCONNECTED', handle: null, profileUrl: null, followers: null,
        collectedAt: null, requestId: null, snapshotId: null, errorCode: null }, tx);
    });
  }
}
