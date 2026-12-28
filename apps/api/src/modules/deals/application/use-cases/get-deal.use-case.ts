import { Injectable } from '@nestjs/common';
import { UsersRepository } from '@/modules/identity/application/ports/identity.repository';
import { TransactionRunner } from '@/shared/application/transaction';
import type { CounterOffer } from '../../domain/counter-offer';
import type { Deal } from '../../domain/deal';
import type { Dispute } from '../../domain/dispute';
import type { Delivery } from '../../domain/delivery';
import type { Message } from '../../domain/message';
import type { DealStatus } from '../../domain/deal-status';
import {
  DeliveriesRepository,
  MessagesRepository,
} from '../ports/conversation.repository';
import { CounterOffersRepository } from '../ports/counter-offers.repository';
import { DisputesRepository } from '../ports/disputes.repository';
import { DealsRepository } from '../ports/deals.repository';
import { requireParticipant } from './deal-access';

export interface GetDealInput {
  actorUserId: string;
  dealId: string;
  messageLimit?: number;
}

export interface DealDetail {
  deal: Deal;
  messages: Message[];
  deliveries: Delivery[];
  /** Toda a negociação, por ordem. Vazia na esmagadora maioria dos pedidos. */
  counterOffers: CounterOffer[];
  /**
   * A disputa aberta, se houver.
   *
   * Vai no detalhe porque é o que decide o que o ecrã pode oferecer: quem a
   * abriu pode retirá-la, e quem não a abriu não.
   */
  dispute: Dispute | null;
  viewerRole: 'buyer' | 'creator';
  counterparty: { displayName: string } | null;
}

@Injectable()
export class GetDealUseCase {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly deals: DealsRepository,
    private readonly messages: MessagesRepository,
    private readonly deliveries: DeliveriesRepository,
    private readonly counterOffers: CounterOffersRepository,
    private readonly disputes: DisputesRepository,
    private readonly users: UsersRepository,
  ) {}

  async execute(input: GetDealInput): Promise<DealDetail> {
    return this.transactions.run(async (tx) => {
      const found = await this.deals.findById(input.dealId, tx);
      const deal = requireParticipant(found, input.actorUserId, input.dealId);
      const other = await this.users.findById(deal.isBuyer(input.actorUserId) ? deal.creatorUserId : deal.buyerUserId, tx);

      return {
        deal,
        messages: await this.messages.listByDeal(deal.id, input.messageLimit ?? 100, tx),
        deliveries: await this.deliveries.listByDeal(deal.id, tx),
        counterOffers: await this.counterOffers.listByDeal(deal.id, tx),
        dispute: await this.disputes.findOpenByDeal(deal.id, tx),
        viewerRole: deal.isBuyer(input.actorUserId) ? 'buyer' : 'creator',
        counterparty: other ? { displayName: other.displayName } : null,
      };
    });
  }
}

export interface ListDealsInput {
  actorUserId: string;
  role: 'buyer' | 'creator';
  status?: DealStatus;
  limit?: number;
}

/**
 * Cada pedido da lista com o nome de quem está do outro lado.
 *
 * É a **mesma** informação que `GetDealUseCase` já devolve no detalhe, e pela
 * mesma razão: quem lê é parte do pedido e já conversa com essa pessoa. Sai só
 * o nome — nunca telefone, nunca identificador.
 */
export interface DealListEntry {
  deal: Deal;
  counterparty: { displayName: string } | null;
}

@Injectable()
export class ListDealsUseCase {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly deals: DealsRepository,
    private readonly users: UsersRepository,
  ) {}

  async execute(input: ListDealsInput): Promise<DealListEntry[]> {
    return this.transactions.run(async (tx) => {
      const deals = await this.deals.listFor(
        {
          userId: input.actorUserId,
          role: input.role,
          status: input.status,
          limit: input.limit ?? 50,
        },
        tx,
      );

      // Uma leitura por pessoa distinta, e não uma por pedido: a mesma pessoa
      // costuma aparecer em vários pedidos da mesma lista.
      const nomes = new Map<string, string | null>();
      for (const deal of deals) {
        const outro = deal.isBuyer(input.actorUserId) ? deal.creatorUserId : deal.buyerUserId;
        if (!nomes.has(outro)) nomes.set(outro, (await this.users.findById(outro, tx))?.displayName ?? null);
      }

      return deals.map((deal) => {
        const nome = nomes.get(deal.isBuyer(input.actorUserId) ? deal.creatorUserId : deal.buyerUserId) ?? null;
        return { deal, counterparty: nome ? { displayName: nome } : null };
      });
    });
  }
}
