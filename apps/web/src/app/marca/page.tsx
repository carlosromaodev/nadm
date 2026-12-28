'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { BrandWorkspace } from '@/components/brand-workspace';
import { deadlineProgress } from '@/components/creator-queue';
import { Icon } from '@/components/icon';
import { ACarregar } from '@/components/states';
import { Avatar, LoadError } from '@/components/viewer-ui';
import { readBrandAccount, type BrandAccount } from '@/lib/brand-account';
import { estadoVisual } from '@/lib/deal-state';
import { formatMoney } from '@/lib/money';
import { publishNavBadges } from '@/lib/nav-badges';
import { useBuyerDeals, useResource, type ViewerProfile } from '@/lib/viewer-data';
import type { Deal } from '@/lib/api';

/**
 * O workspace da marca (W3).
 *
 * O design dá-lhe tema claro de escritório, dois grupos na coluna e uma tabela
 * de campanhas com o detalhe ao lado. O que está aqui é isso, com os pedidos
 * reais desta conta — e **sem** as três coisas que o quadro desenha e o produto
 * não tem: equipa com papéis, facturação de empresa e orçamento mensal. Em vez
 * de as simular, diz-se que não existem; uma campanha com quatro peças também
 * não existe, e por isso a coluna «Peças» é o prazo, que é real.
 *
 * O tema **não é forçado a claro**: a marca tem ecrãs de telemóvel nos mesmos
 * tokens e o utilizador já escolheu o seu. Impor um aqui contradizia essa
 * escolha a meio do mesmo papel.
 */
export default function BrandWorkspacePage() {
  const deals = useBuyerDeals();
  const profiles = useResource<{ profiles: ViewerProfile[] }>('/profiles');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [brand, setBrand] = useState<BrandAccount | null>(null);
  useEffect(() => setBrand(readBrandAccount()), []);
  const rows = useMemo(() => (deals.data?.data ?? []).map((deal) => ({
    deal,
    creator: profiles.data?.profiles.find((profile) => profile.offers.some((offer) => offer.id === deal.offer.id)),
  })), [deals.data, profiles.data]);
  const porDecidir = rows.filter(({ deal }) => deal.status === 'DELIVERED' || deal.status === 'COUNTER_OFFERED').length;
  useEffect(() => { publishNavBadges({ '/marca/caixa': porDecidir }); }, [porDecidir]);

  if (deals.loading || profiles.loading) return <ACarregar />;
  if (deals.error) return <LoadError message={deals.error} retry={deals.retry} />;

  const selected = rows.find((row) => row.deal.id === selectedId) ?? rows[0];
  const emCurso = rows.filter(({ deal }) => !['PAID', 'APPROVED', 'DECLINED', 'REFUNDED', 'EXPIRED'].includes(deal.status));
  const fechadas = rows.filter(({ deal }) => deal.escrowStatus === 'RELEASED');
  const moeda = rows[0]?.deal.amount.currency ?? 'AOA';
  const retido = rows.filter(({ deal }) => deal.escrowStatus === 'HELD').reduce((sum, { deal }) => sum + BigInt(deal.amount.amount), 0n);
  const gasto = fechadas.reduce((sum, { deal }) => sum + BigInt(deal.amount.amount), 0n);
  // Média em cêntimos inteiros. Dividir dinheiro é `BigInt`, nunca ponto flutuante.
  const medio = fechadas.length ? gasto / BigInt(fechadas.length) : null;
  const now = new Date();

  return <><div className="flex h-full min-h-0 flex-1 flex-col lg:hidden"><BrandWorkspace /></div><div data-conta="marca" className="brand-workspace brand-desktop-v4 rolo min-h-0 flex-1 bg-bg text-ink">
    <aside className="brand-sidebar">
      <Link href="/marca" className="brand-identity">
        <span className="brand-identity-mark"><Icon name="briefcase" className="size-[18px]" /></span>
        <span className="min-w-0"><b>{brand?.name ?? 'Espaço da marca'}</b><small>{brand ? 'Conta de empresa' : 'Conta de marca'}</small></span>
      </Link>
      <nav aria-label="Área da marca">
        <BrandNav href="/marca" icon="home" label="Painel" active />
        <BrandNav href="/marca/campanhas" icon="briefcase" label="Campanhas" count={rows.length} />
        <BrandNav href="/marca/criadores" icon="search" label="Criadores" />
        <BrandNav href="/marca/caixa" icon="inbox" label="Caixa" count={porDecidir} />
        <span className="brand-nav-group">Empresa</span>
        <BrandNav href="/definicoes" icon="settings" label="Definições" />
      </nav>
      <div className="brand-sidebar-card">
        <span className="rotulo">Retido em campanhas</span>
        <b className="algarismos">{formatMoney({ amount: retido.toString(), currency: moeda })}</b>
        <small>Liberta-se à medida que aprovas cada entrega. Equipa, facturação de empresa e orçamento mensal ainda não existem nesta conta.</small>
      </div>
      <Link href="/inicio" className="brand-sidebar-exit">Voltar ao modo espectador</Link>
    </aside>

    <main className="brand-main">
      <header className="brand-header">
        <div>
          <p className="rotulo">Workspace da marca</p>
          <h1>Campanhas</h1>
          <p>{emCurso.length} a decorrer · {porDecidir} à tua decisão · {fechadas.length} fechadas</p>
        </div>
        <Link href="/marca/criadores" className="brand-new">+ Nova campanha</Link>
      </header>

      <section className="brand-kpis">
        <article><span>Retido em campanhas</span><strong className="algarismos">{formatMoney({ amount: retido.toString(), currency: moeda })}</strong><small>liberta à medida que cada entrega é aprovada</small></article>
        <article><span>Entregas por aprovar</span><strong className="algarismos">{porDecidir} de {rows.length}</strong><small>{porDecidir ? 'esperam uma decisão tua' : 'nada à tua espera'}</small></article>
        <article><span>Custo por campanha</span><strong className="algarismos">{medio === null ? '—' : formatMoney({ amount: medio.toString(), currency: moeda })}</strong><small>média das campanhas já pagas</small></article>
      </section>

      <div className="brand-layout">
        <section className="brand-table" role="table" aria-label="Campanhas desta conta">
          <div className="brand-table-head" role="row"><span role="columnheader">Campanha</span><span role="columnheader">Criador</span><span role="columnheader">Prazo</span><span role="columnheader">Valor</span><span role="columnheader">Estado</span></div>
          {rows.length ? rows.map(({ deal, creator }) => {
            const state = estadoVisual(deal.status, deal.escrowStatus);
            const progresso = deadlineProgress(deal, now);
            return <button key={deal.id} type="button" role="row" onClick={() => setSelectedId(deal.id)} aria-current={selected?.deal.id === deal.id ? 'true' : undefined} className={selected?.deal.id === deal.id ? 'is-selected' : ''}>
              <span className="brand-cell-campaign" role="cell"><strong>{deal.offer.title}</strong><small>{deal.reference}{deal.brief ? ` · ${deal.brief.slice(0, 48)}` : ''}</small></span>
              <span className="brand-cell-creator" role="cell"><Avatar name={creator?.displayName ?? deal.offer.title} url={creator?.avatarUrl} /><span>{creator?.displayName ?? '—'}</span></span>
              <span className="brand-cell-due" role="cell"><small>{deal.dueAt ? new Date(deal.dueAt).toLocaleDateString('pt-AO') : '—'}</small>{progresso === null ? null : <i aria-hidden="true"><span style={{ width: `${progresso}%` }} /></i>}</span>
              <strong className="algarismos brand-cell-value" role="cell">{formatMoney(deal.amount)}</strong>
              <span className={`brand-status ${state.tom}`} role="cell">{state.etiqueta}</span>
            </button>;
          }) : <div className="p-10 text-center"><h2 className="text-lg font-[1000]">Ainda sem campanhas</h2><p className="mt-2 text-sm font-[700] text-dim">Escolhe um criador e envia o primeiro briefing da marca.</p><Link href="/marca/criadores" className="mt-5 inline-flex rounded-full bg-lime px-5 py-3 font-[1000] text-lime-ink">Descobrir criadores</Link></div>}
        </section>

        <aside className="brand-detail">{selected ? <BrandCase row={selected} /> : <p className="text-sm font-[700] text-dim">Escolhe uma campanha para ver o detalhe.</p>}</aside>
      </div>
    </main>
  </div></>;
}

/**
 * O detalhe da campanha, com a conta inteira.
 *
 * Os quatro números vêm do `Deal` — preço acordado, taxa do comprador, total
 * pago e o que o criador recebe. Não se calcula percentagem nenhuma aqui: a
 * repartição é do servidor, e são **duas** metades de 5%, por isso o que o
 * criador recebe não é o total menos a taxa que a marca pagou.
 */
function BrandCase({ row }: { row: { deal: Deal; creator?: ViewerProfile } }) {
  const { deal, creator } = row;
  const state = estadoVisual(deal.status, deal.escrowStatus);
  return <>
    <header className="brand-case-head"><span className="rotulo">Campanha</span><span className={`brand-status ${state.tom}`}>{state.etiqueta}</span></header>
    <h2>{deal.offer.title}</h2>
    <div className="brand-case-creator">
      <Avatar name={creator?.displayName ?? deal.offer.title} url={creator?.avatarUrl} large />
      <div className="min-w-0"><b>{creator?.displayName ?? 'Criador'}</b><small>{creator ? `@${creator.handle}${creator.category ? ` · ${creator.category}` : ''}` : deal.reference}</small></div>
    </div>
    {deal.brief && <p className="brand-case-brief">{deal.brief}</p>}
    <dl className="brand-case-money">
      <div><dt>Valor acordado</dt><dd className="algarismos">{formatMoney(deal.price)}</dd></div>
      <div><dt>Taxa da NaDM</dt><dd className="algarismos">{formatMoney(deal.buyerFee)}</dd></div>
      <div><dt>Pagaste</dt><dd className="algarismos">{formatMoney(deal.amount)}</dd></div>
      <div><dt>O criador recebe</dt><dd className="algarismos">{formatMoney(deal.creatorNet)}</dd></div>
    </dl>
    <p className="brand-case-state">O dinheiro está {state.retido}.</p>
    <Link href={`/deals/${deal.id}`} className="brand-case-primary">{deal.status === 'DELIVERED' ? 'Rever a entrega' : 'Abrir a campanha'}</Link>
    {creator && <Link href={`/${creator.handle}/dm`} className="brand-case-secondary">Mensagem directa</Link>}
    <p className="brand-case-note">Uma campanha é um pedido com um criador. Peças avulsas, aprovação por peça e facturação de empresa ainda não estão disponíveis.</p>
  </>;
}

function BrandNav({ href, icon, label, active = false, count }: { href: string; icon: Parameters<typeof Icon>[0]['name']; label: string; active?: boolean; count?: number }) {
  return <Link href={href} aria-current={active ? 'page' : undefined} className={active ? 'active' : ''}><Icon name={icon} className="size-5" />{label}{count ? <span className="brand-nav-count algarismos">{count}</span> : null}</Link>;
}
