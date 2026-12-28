'use client';
import Link from 'next/link';
import { Flor } from './flor';
import { Icon } from './icon';
import { estadoVisual, type Tom } from '@/lib/deal-state';
import { creatorDeadline } from '@/lib/creator-api';
import { formatMoney } from '@/lib/money';
import { formatFollowers, type SocialAccount } from '@/lib/social-accounts';
import type { AvailabilityWindow, Deal, Offer } from '@/lib/api';

/**
 * As três peças que o design 6 acrescentou ao P12.
 *
 * O anel de prazo, a bolha de conversa e as flores por vaga vêm do ficheiro de
 * design com as medidas dele. O que muda é a origem dos números: aqui são os do
 * pedido e das janelas de disponibilidade, não os do protótipo.
 */

const COR: Record<Tom, string> = { ok: 'var(--color-lime-text)', espera: 'var(--color-amber)', mau: 'var(--color-danger)' };

/**
 * Quanto do prazo já passou, entre 0 e 100. Sem prazo não há anel a mostrar:
 * devolve `null` em vez de fingir uma percentagem.
 */
export function deadlineProgress(deal: Deal, now: Date): number | null {
  const deadline = deal.dueAt ?? deal.expiresAt;
  if (!deadline) return null;
  const end = Date.parse(deadline);
  const start = Date.parse(deal.acceptedAt ?? deal.createdAt);
  if (!Number.isFinite(end) || !Number.isFinite(start) || end <= start) return null;
  const elapsed = (now.getTime() - start) / (end - start) * 100;
  return Math.max(0, Math.min(100, Math.round(elapsed)));
}

/**
 * A fila de DM em bolhas (P12).
 *
 * A primeira linha é quem pediu, como no design. O nome vem da listagem, que o
 * devolve pela mesma razão que o detalhe já o devolvia: quem lê é parte do
 * pedido. Sem nome — pedido antigo, conta apagada — fica a referência, que é o
 * que identifica a conversa sem inventar uma pessoa.
 */
export function CreatorQueue({ deals }: { deals: Deal[] }) {
  const now = new Date();
  return <ol className="p12-queue">{deals.map((deal, index) => {
    const state = estadoVisual(deal.status, deal.escrowStatus);
    const cor = COR[state.tom];
    const progress = deadlineProgress(deal, now);
    const deadline = creatorDeadline(deal);
    return <li key={deal.id}>
      <Link href={`/deals/${deal.id}`} className="p12-queue-row" style={{ animationDelay: (index * 0.07).toFixed(2) + 's' }}>
        <span className="p12-queue-avatar">
          {progress === null
            ? <span aria-hidden="true" className="p12-queue-ring is-empty" />
            : <span aria-hidden="true" className="p12-queue-ring" style={{ background: `conic-gradient(${cor} ${progress}%, var(--color-surface2) 0)` }} />}
          <span aria-hidden="true" className="p12-queue-initial">{(deal.counterparty?.displayName ?? deal.reference).slice(0, 1).toUpperCase()}</span>
        </span>
        <span className="p12-queue-bubble" style={index === 0 ? { borderColor: `color-mix(in oklch, ${cor} 45%, var(--color-line))` } : undefined}>
          <span className="p12-queue-line">
            <span className={`p12-queue-who ${deal.counterparty ? '' : 'algarismos'}`}>{deal.counterparty?.displayName ?? deal.reference}</span>
            <span className="p12-queue-when" style={{ color: cor }}>{deadline || state.etiqueta}</span>
          </span>
          <span className="p12-queue-line">
            <span className="p12-queue-what">{deal.offer.title}</span>
            <span className="p12-queue-price algarismos">{formatMoney(deal.creatorNet)}</span>
          </span>
        </span>
      </Link>
    </li>;
  })}</ol>;
}

/** O alcance dentro do cartão da carteira, como o design o encaixa (P12). */
export function ReachButton({ accounts, onOpen }: { accounts: SocialAccount[]; onOpen: string }) {
  const counted = accounts.filter(account => account.followers !== null);
  const total = counted.length ? counted.reduce((sum, account) => sum + BigInt(account.followers!), 0n) : null;
  const pending = accounts.some(account => account.status === 'PENDING');
  return <Link href={onOpen} className="p12-reach toque">
    <span className="p12-reach-icons" aria-hidden="true">
      {(counted.length ? counted : accounts).slice(0, 3).map(account => <span key={account.platform}><Icon name={account.platform} className="size-[11px]" /></span>)}
      {!accounts.length ? <span><Icon name="plus" className="size-[11px]" /></span> : null}
    </span>
    <span className="p12-reach-label">{accounts.length ? 'Alcance total nas redes' : 'Somar o alcance das tuas redes'}</span>
    <span className="p12-reach-total algarismos">{total !== null ? formatFollowers(total) : pending ? 'a ler…' : '—'}</span>
  </Link>;
}

/**
 * As vagas de hoje, oferta a oferta (P12).
 *
 * Uma flor por vaga, lima o que está livre. As janelas são as reais: uma oferta
 * sem janela para hoje não aparece, porque não tem vagas para mostrar.
 */
export function SlotFlowers({ offers, windows, now }: { offers: Offer[]; windows: AvailabilityWindow[]; now: Date }) {
  const today = windows.filter(window => new Date(window.startsAt).toDateString() === now.toDateString());
  const rows = offers.map(offer => {
    const own = today.filter(window => window.offerId === offer.id);
    const total = own.reduce((sum, window) => sum + window.slotsTotal, 0);
    const free = own.reduce((sum, window) => sum + window.slotsFree, 0);
    return { id: offer.id, title: offer.title, total, free };
  }).filter(row => row.total > 0);
  if (!rows.length) return null;
  return <div className="p12-slots">{rows.map(row => <div key={row.id} className="p12-slot-row">
    <div className="min-w-0 flex-1">
      <p className="p12-slot-name">{row.title}</p>
      <p className={`p12-slot-note ${row.free === 0 ? 'is-empty' : ''}`}>{slotsNote(row.total, row.total - row.free)}</p>
    </div>
    <span className="p12-slot-flowers" aria-hidden="true">{Array.from({ length: Math.min(row.total, 8) }, (_, index) => <Flor
      key={index}
      className={index < row.free ? 'anima-carimbo' : ''}
      style={{ animationDelay: (index * 0.06).toFixed(2) + 's' }}
      fill={index < row.free ? 'var(--color-lime)' : 'var(--color-surface2)'}
    />)}</span>
  </div>)}</div>;
}

export function slotsNote(total: number, used: number): string {
  const free = Math.max(0, total - used);
  if (free === 0) return 'esgotado hoje';
  return `${free} ${free === 1 ? 'vaga livre' : 'vagas livres'} de ${total}`;
}
