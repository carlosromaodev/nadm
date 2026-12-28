import { Injectable } from '@nestjs/common';
import { Clock } from '@/core/clock/clock';
import { SocialAccountsRepository } from '../ports/social-accounts.repository';
import { SocialMetricsGateway } from '../ports/social-metrics.gateway';
import { LOOKUP_TIMEOUT_MS, POLL_COOLDOWN_MS } from '../../domain/social-account';
import { SOCIAL_POLL_LEASE_MS, settleSharedSocialLookup } from './social-accounts.use-case';

/**
 * Quem termina a consulta quando ninguém está a olhar.
 *
 * Sem isto, uma recolha assíncrona só avança enquanto o ecrã do criador estiver
 * aberto a perguntar — fecha-se a aplicação a meio do registo e a contagem fica
 * pendente até alguém voltar. O trabalhador pega nas recolhas elegíveis, fala
 * com o fornecedor e conclui **todas as cópias** do mesmo `@`.
 *
 * Não abre recolhas novas e não gasta dinheiro: só acompanha as que já foram
 * pagas. A lease impede que o trabalhador e um telefone poliquem o mesmo
 * snapshot ao mesmo tempo.
 */
@Injectable()
export class SweepSocialLookupsUseCase {
  constructor(
    private readonly accounts: SocialAccountsRepository,
    private readonly gateway: SocialMetricsGateway,
    private readonly clock: Clock,
  ) {}

  async execute(limit = 10): Promise<{ polled: number; expired: number }> {
    const now = this.clock.now();
    // Primeiro a limpeza: uma reserva cujo processo morreu antes de guardar o
    // snapshot ficaria pendente para sempre e bloquearia o `@` para todos.
    const expired = await this.accounts.expirePending(new Date(now.getTime() - LOOKUP_TIMEOUT_MS));

    let polled = 0;
    for (let attempt = 0; attempt < limit; attempt += 1) {
      const claimed = await this.accounts.claimPendingPoll({
        eligibleBefore: new Date(this.clock.now().getTime() - POLL_COOLDOWN_MS),
        leaseUntil: new Date(this.clock.now().getTime() + SOCIAL_POLL_LEASE_MS),
      });
      if (!claimed) break;
      await settleSharedSocialLookup(this.accounts, this.gateway, this.clock, claimed);
      polled += 1;
    }
    return { polled, expired };
  }
}
