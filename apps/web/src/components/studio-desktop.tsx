'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Icon } from './icon';
import { Rotulo } from './ui';
import { deadlineProgress } from './creator-queue';
import { creatorDeadline } from '@/lib/creator-api';
import { estadoVisual, type Tom } from '@/lib/deal-state';
import { formatMoney, type MoneyValue } from '@/lib/money';
import type { Deal, WalletEntry } from '@/lib/api';

/**
 * As superfícies que o W2 acrescenta ao painel do criador e que a coluna de
 * 390px nunca pôde mostrar: a fila como tabela a sério, o dinheiro em três
 * cartões e a coluna direita com as vagas, o risco do dia e o link.
 *
 * Todas lêem o que o painel já carregou. Nenhuma inventa número: onde o produto
 * não mede — visitas ao perfil, taxa de resposta — diz-se que não mede.
 */

const COR: Record<Tom, string> = { ok: 'var(--color-lime-text)', espera: 'var(--color-amber)', mau: 'var(--color-danger)' };

/** O tipo de oferta por palavras, como a coluna «Tipo» da tabela o escreve. */
const TIPO: Record<string, string> = {
  VIDEO_RESPONSE: 'Resposta em vídeo',
  WRITTEN_QUESTION: 'Pergunta escrita',
  PRIORITY_DM: 'DM prioritária',
  BOOKING: 'Chamada marcada',
  CONTENT_UNLOCK: 'Conteúdo',
  MEMBERSHIP: 'Adesão',
  TIP: 'Mimo',
};
export function tipoDaOferta(kind: string, title: string): string {
  return TIPO[kind] ?? title;
}

/**
 * A fila em tabela (W2).
 *
 * As cinco colunas do design, com o prazo a desenhar-se como barra. O botão da
 * última coluna é a mesma ligação da linha; fica lá porque o design o desenha e
 * porque dá um alvo de toque a quem navega por teclado sem ler a linha toda.
 */
export function StudioQueueTable({ deals }: { deals: Deal[] }) {
  const now = new Date();
  return <div className="w2-table" role="table" aria-label="Pedidos que exigem resposta">
    <div className="w2-table-head" role="row"><span role="columnheader">Quem e o quê</span><span role="columnheader">Tipo</span><span role="columnheader">Valor</span><span role="columnheader">Prazo</span><span role="columnheader" aria-label="Abrir" /></div>
    {deals.map(deal => {
      const state = estadoVisual(deal.status, deal.escrowStatus);
      const cor = COR[state.tom];
      const progress = deadlineProgress(deal, now);
      const prazo = creatorDeadline(deal) || state.etiqueta;
      const quem = deal.counterparty?.displayName ?? deal.reference;
      return <Link key={deal.id} href={`/deals/${deal.id}`} className="w2-table-row" role="row" aria-label={`${quem} · ${deal.offer.title} · ${prazo}`}>
        <span className="w2-cell-who" role="cell"><i aria-hidden="true">{quem.slice(0, 1).toUpperCase()}</i><span className="min-w-0"><b>{quem}</b><small>{deal.offer.title}</small></span></span>
        <span className="w2-cell-kind" role="cell">{tipoDaOferta(deal.offer.kind, deal.offer.title)}</span>
        <span className="w2-cell-value algarismos" role="cell">{formatMoney(deal.creatorNet)}</span>
        <span className="w2-cell-due" role="cell"><b style={{ color: cor }}>{prazo}</b>{progress === null ? null : <i aria-hidden="true"><span style={{ width: `${progress}%`, background: cor }} /></i>}</span>
        <span className="w2-cell-go" role="cell" aria-hidden="true"><Icon name="arrow" className="size-[14px]" /></span>
      </Link>;
    })}
  </div>;
}

/**
 * «Se não responderes hoje» (W2).
 *
 * O valor é o que volta para quem pediu se o prazo expirar sem resposta — a
 * soma do que o comprador pagou, não do que o criador receberia. Sem prazo a
 * vencer hoje o cartão não aparece: um aviso permanente deixa de ser aviso.
 */
export function StudioRiskCard({ deals, now }: { deals: Deal[]; now: Date }) {
  const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();
  const atRisk = deals.filter(deal => {
    const deadline = deal.dueAt ?? deal.expiresAt;
    return deadline ? Date.parse(deadline) <= endOfDay : false;
  });
  if (!atRisk.length) return null;
  const total = atRisk.reduce((sum, deal) => sum + BigInt(deal.amount.amount), 0n);
  const names = [...new Set(atRisk.map(deal => deal.counterparty?.displayName?.split(' ')[0]).filter(Boolean))] as string[];
  const quem = names.length === 0 ? 'quem pediu'
    : names.length === 1 ? names[0]
    : names.length === 2 ? `${names[0]} e ${names[1]}`
    : `${names.slice(0, 2).join(', ')} e mais ${names.length - 2}`;
  return <section className="w2-risk">
    <p className="w2-risk-label"><i aria-hidden="true" />Se não responderes hoje</p>
    <p className="algarismos w2-risk-value">{formatMoney({ amount: total.toString(), currency: atRisk[0].amount.currency })}</p>
    <p className="w2-risk-copy">volta{atRisk.length === 1 ? '' : 'm'} para {quem}. O prazo é do servidor: expira sozinho, sem ninguém carregar em nada.</p>
    <Link href="/estudio/caixa" className="w2-risk-action">Abrir a caixa</Link>
  </section>;
}

/** O teu link (W2): copiar, e os números que o produto mede de facto. */
export function StudioLinkCard({ handle, deals, now }: { handle: string; deals: Deal[]; now: Date }) {
  const [copied, setCopied] = useState<'done' | 'failed' | null>(null);
  const url = `nadm.ao/${handle}`;
  const week = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - index));
    return deals.filter(deal => new Date(deal.createdAt).toDateString() === day.toDateString()).length;
  });
  const peak = Math.max(...week, 1);
  const month = deals.filter(deal => new Date(deal.createdAt).getMonth() === now.getMonth() && new Date(deal.createdAt).getFullYear() === now.getFullYear());
  const closed = month.filter(deal => deal.escrowStatus === 'RELEASED');
  async function copy() {
    try {
      await navigator.clipboard.writeText(`https://${url}`);
      setCopied('done');
    } catch {
      setCopied('failed');
    }
  }
  return <section className="w2-link">
    <Rotulo>O teu link</Rotulo>
    <div className="w2-link-row"><span className="algarismos">{url}</span><button type="button" onClick={() => void copy()}>{copied === 'done' ? 'Copiado' : 'Copiar'}</button></div>
    {copied === 'failed' && <p role="alert" className="w2-link-note">Não foi possível copiar neste navegador. O endereço está acima.</p>}
    <span className="w2-link-bars" aria-hidden="true">{week.map((count, index) => <i key={index} style={{ height: `${Math.max(8, Math.round(count * 100 / peak))}%`, opacity: count ? 1 : .35 }} />)}</span>
    <div className="w2-link-facts"><div><b className="algarismos">{month.length}</b><small>pedidos este mês</small></div><div><b className="algarismos">{closed.length}</b><small>já pagos</small></div></div>
    <p className="w2-link-note">As barras são os pedidos dos últimos sete dias. Visitas ao perfil ainda não são contadas.</p>
  </section>;
}

/**
 * «Retido» e «Este mês» (W2), com as barras do design.
 *
 * As proporções fazem-se em `BigInt`: a barra é uma percentagem inteira de
 * cêntimos, nunca um valor monetário convertido em `Number`.
 */
export function StudioHeldCard({ reserved, deals, now }: { reserved: MoneyValue; deals: Deal[]; now: Date }) {
  const running = deals.filter(deal => deal.escrowStatus === 'HELD');
  return <section className="w2-money">
    <p className="w2-money-label"><i className="is-held" aria-hidden="true" />Retido</p>
    <p className="algarismos w2-money-value">{formatMoney(reserved)}</p>
    <p className="w2-money-note">{running.length} {running.length === 1 ? 'trabalho em curso' : 'trabalhos em curso'}</p>
    <div className="w2-money-bars" aria-hidden="true">{running.slice(0, 3).map(deal => {
      const progress = deadlineProgress(deal, now);
      return <i key={deal.id}><span style={{ width: `${progress ?? 0}%` }} /></i>;
    })}</div>
  </section>;
}

export function StudioMonthCard({ entries, total, deals, now }: { entries: WalletEntry[]; total: MoneyValue; deals: Deal[]; now: Date }) {
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - index));
    return entries
      .filter(entry => entry.direction === 'CREDIT' && new Date(entry.occurredAt).toDateString() === day.toDateString())
      .reduce((sum, entry) => sum + BigInt(entry.amount.amount), 0n);
  });
  const peak = days.reduce((max, value) => (value > max ? value : max), 0n);
  const clients = new Set(deals.map(deal => deal.counterparty?.displayName).filter(Boolean)).size;
  return <section className="w2-money">
    <p className="w2-money-label"><i className="is-month" aria-hidden="true" />Este mês</p>
    <p className="algarismos w2-money-value">{formatMoney(total)}</p>
    <p className="w2-money-note">{deals.length} {deals.length === 1 ? 'trabalho' : 'trabalhos'}{clients ? ` · ${clients} ${clients === 1 ? 'cliente' : 'clientes'}` : ''}</p>
    <span className="w2-month-bars" aria-hidden="true">{days.map((value, index) => <i key={index} style={{ height: peak > 0n ? `${Number(value * 100n / peak)}%` : '6%', opacity: value > 0n ? 1 : .3 }} />)}</span>
  </section>;
}

/** A entrada de pesquisa do topo de W2. Quem pesquisa é a caixa, que já o faz. */
export function StudioSearchLink() {
  return <Link href="/estudio/caixa" className="w2-search"><Icon name="search" className="size-[15px]" /><span>Procurar pedido, cliente, valor</span></Link>;
}
