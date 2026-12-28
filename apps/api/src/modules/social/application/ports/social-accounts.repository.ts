import type { TxContext } from '@/shared/application/transaction';
import type { SocialAccount, SocialPlatform } from '../../domain/social-account';
export abstract class SocialAccountsRepository {
  /** Serializa alterações/reservas deste perfil, mesmo antes da primeira linha. */
  abstract lockProfile(profileId: string, tx: TxContext): Promise<void>;
  /** A consulta durante o registo pertence ao actor, mesmo antes de existir perfil. */
  abstract lockUser(userId: string, tx: TxContext): Promise<void>;
  abstract listByUser(userId: string, tx?: TxContext): Promise<SocialAccount[]>;
  abstract list(profileId: string, tx?: TxContext): Promise<SocialAccount[]>;
  /** Serializa a reserva publica de uma consulta, mesmo entre utilizadores. */
  abstract lockLookup(platform: SocialPlatform, handle: string, tx: TxContext): Promise<void>;
  /** Uma consulta publica ja em curso pode ser acompanhada por outra conta. */
  abstract findPending(platform: SocialPlatform, handle: string, requestedAfter: Date, tx?: TxContext): Promise<SocialAccount | null>;
  /** Reutiliza apenas medições exactas e prontas; nunca PENDING/FAILED. */
  abstract findRecentReady(platform: SocialPlatform, handle: string, collectedAfter: Date, tx?: TxContext): Promise<SocialAccount | null>;
  abstract save(account: SocialAccount, tx?: TxContext): Promise<void>;
  /** Uma resposta atrasada nunca religa uma rede removida. */
  abstract complete(id: string, requestId: string, patch: Partial<SocialAccount>): Promise<void>;
  /** Conclui todas as copias da mesma recolha, sem tocar em @ trocado/removido. */
  abstract completeShared(platform: SocialPlatform, handle: string, requestId: string, patch: Partial<SocialAccount>): Promise<void>;
  /**
   * Reserva atomicamente um poll e aplica uma lease a todas as copias. Sem
   * `lookup`, escolhe a proxima recolha elegivel para o worker.
   */
  abstract claimPendingPoll(input: {
    eligibleBefore: Date;
    leaseUntil: Date;
    lookup?: { platform: SocialPlatform; handle: string; requestId: string };
  }): Promise<SocialAccount | null>;
  /** Recupera reservas cujo processo morreu antes de guardar/concluir o snapshot. */
  abstract expirePending(requestedBefore: Date): Promise<number>;
}
