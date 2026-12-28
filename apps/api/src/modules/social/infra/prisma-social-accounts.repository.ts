import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/core/database/prisma.service';
import { clientFrom } from '@/core/database/prisma-transaction';
import type { TxContext } from '@/shared/application/transaction';
import { SocialAccountsRepository } from '../application/ports/social-accounts.repository';
import type { SocialAccount, SocialPlatform } from '../domain/social-account';
@Injectable()
export class PrismaSocialAccountsRepository extends SocialAccountsRepository {
  constructor(private readonly prisma: PrismaService) { super(); }
  async lockProfile(profileId: string, tx: TxContext) {
    await clientFrom(this.prisma, tx).$queryRaw(Prisma.sql`SELECT u.id FROM users u JOIN profiles p ON p.user_id = u.id WHERE p.id = ${profileId}::uuid FOR UPDATE OF u`);
  }
  async lockUser(userId: string, tx: TxContext) {
    await clientFrom(this.prisma, tx).$queryRaw(Prisma.sql`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`);
  }
  /**
   * `$executeRaw`, e não `$queryRaw`: `pg_advisory_xact_lock` devolve `void`, e
   * o Prisma não sabe desserializar essa coluna — a consulta rebentava com
   * «Failed to deserialize column of type 'void'» antes sequer de chegar ao
   * fornecedor.
   */
  async lockLookup(platform: SocialPlatform, handle: string, tx: TxContext) {
    await clientFrom(this.prisma, tx).$executeRaw(Prisma.sql`
      SELECT pg_advisory_xact_lock(hashtextextended(${this.lookupKey(platform, handle)}, 0))
    `);
  }
  async listByUser(userId: string, tx?: TxContext): Promise<SocialAccount[]> {
    return await clientFrom(this.prisma, tx).socialAccount.findMany({ where: { userId }, orderBy: { platform: 'asc' } }) as SocialAccount[];
  }
  async list(profileId: string, tx?: TxContext): Promise<SocialAccount[]> {
    const profile = await clientFrom(this.prisma, tx).profile.findUnique({ where: { id: profileId }, select: { userId: true } });
    return profile ? this.listByUser(profile.userId, tx) : [];
  }
  async findPending(platform: SocialPlatform, handle: string, requestedAfter: Date, tx?: TxContext): Promise<SocialAccount | null> {
    return await clientFrom(this.prisma, tx).socialAccount.findFirst({
      where: { platform, handle, status: 'PENDING', requestId: { not: null }, requestedAt: { gte: requestedAfter } },
      orderBy: { requestedAt: 'desc' },
    }) as SocialAccount | null;
  }
  async findRecentReady(platform: SocialPlatform, handle: string, collectedAfter: Date, tx?: TxContext): Promise<SocialAccount | null> {
    return await clientFrom(this.prisma, tx).socialAccount.findFirst({
      where: { platform, handle, status: 'READY', followers: { not: null }, collectedAt: { gte: collectedAfter } },
      orderBy: { collectedAt: 'desc' },
    }) as SocialAccount | null;
  }
  async save(account: SocialAccount, tx?: TxContext) {
    const client = clientFrom(this.prisma, tx);
    const userId = account.userId ?? (account.profileId ? (await client.profile.findUniqueOrThrow({ where: { id: account.profileId }, select: { userId: true } })).userId : undefined);
    if (!userId) throw new Error('Uma consulta social tem de pertencer a um utilizador.');
    const data = { ...account, userId };
    await client.socialAccount.upsert({ where: { id: account.id }, create: data, update: data });
  }
  async complete(id: string, requestId: string, patch: Partial<SocialAccount>) {
    await this.prisma.socialAccount.updateMany({ where: { id, requestId, status: 'PENDING' }, data: patch });
  }
  async completeShared(platform: SocialPlatform, handle: string, requestId: string, patch: Partial<SocialAccount>) {
    await this.prisma.$transaction(async client => {
      // Emparelha com lockLookup: uma conclusao espera uma nova copia terminar de
      // aderir a recolha, evitando deixa-la PENDING depois da resposta chegar.
      // `$executeRaw` pela mesma razão: o lock devolve `void`.
      await client.$executeRaw(Prisma.sql`
        SELECT pg_advisory_xact_lock(hashtextextended(${this.lookupKey(platform, handle)}, 0))
      `);
      await client.socialAccount.updateMany({ where: { platform, handle, requestId, status: 'PENDING' }, data: patch });
    });
  }
  async claimPendingPoll(input: {
    eligibleBefore: Date;
    leaseUntil: Date;
    lookup?: { platform: SocialPlatform; handle: string; requestId: string };
  }): Promise<SocialAccount | null> {
    return this.prisma.$transaction(async client => {
      const exact = input.lookup ? Prisma.sql`
        AND platform = ${input.lookup.platform}
        AND handle = ${input.lookup.handle}
        AND request_id = ${input.lookup.requestId}::uuid
      ` : Prisma.empty;
      const candidates = await client.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id
        FROM social_accounts
        WHERE status = 'PENDING'
          AND request_id IS NOT NULL
          AND snapshot_id IS NOT NULL
          AND (polled_at IS NULL OR polled_at <= ${input.eligibleBefore})
          ${exact}
        ORDER BY polled_at ASC NULLS FIRST, requested_at ASC NULLS FIRST
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      `);
      if (!candidates[0]) return null;
      const account = await client.socialAccount.findUnique({ where: { id: candidates[0].id } });
      if (!account?.handle || !account.requestId) return null;

      // Varias contas podem ser copias da mesma recolha. A lease consultiva
      // impede duas instancias de escolherem linhas diferentes desse grupo.
      const locks = await client.$queryRaw<Array<{ locked: boolean }>>(Prisma.sql`
        SELECT pg_try_advisory_xact_lock(hashtextextended(${this.lookupKey(account.platform as SocialPlatform, account.handle)}, 0)) AS locked
      `);
      if (!locks[0]?.locked) return null;
      await client.socialAccount.updateMany({
        where: { platform: account.platform, handle: account.handle, requestId: account.requestId, status: 'PENDING' },
        data: { polledAt: input.leaseUntil },
      });
      return { ...account, polledAt: input.leaseUntil } as SocialAccount;
    });
  }
  async expirePending(requestedBefore: Date): Promise<number> {
    const result = await this.prisma.socialAccount.updateMany({
      where: { status: 'PENDING', requestedAt: { lte: requestedBefore } },
      data: { status: 'FAILED', errorCode: 'LOOKUP_TIMEOUT', snapshotId: null },
    });
    return result.count;
  }

  private lookupKey(platform: SocialPlatform, handle: string): string {
    return `social-metrics:${platform}:${handle}`;
  }
}
