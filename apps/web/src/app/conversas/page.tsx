'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Screen } from '@/components/screen';
import { ACarregar } from '@/components/states';
import { ConversationList } from '@/components/buyer-library';
import { HeaderActions, SectionHeading } from '@/components/design-v4';
import { DirectThreads } from '@/components/direct-threads';
import { Chip, LinkAction, LoadError } from '@/components/viewer-ui';
import { Vazio } from '@/components/ui';
import { useBuyerDeals } from '@/lib/viewer-data';
import { useSession } from '@/lib/session';

export default function ConversationsPage() {
  const { ready, userId } = useSession();
  const orders = useBuyerDeals();
  const [filter, setFilter] = useState('Todas');
  const [search, setSearch] = useState('');
  const deals = (orders.data?.data ?? []).filter(deal => (filter !== 'A responder' || ['DELIVERED', 'COUNTER_OFFERED'].includes(deal.status)) && (deal.offer.title + deal.reference).toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  const active = deals.filter(deal => !['PAID', 'DECLINED', 'REFUNDED', 'EXPIRED'].includes(deal.status));
  const closed = deals.filter(deal => ['PAID', 'DECLINED', 'REFUNDED', 'EXPIRED'].includes(deal.status));
  return <Screen header={<><div className="flex items-center justify-between"><div><h1 className="text-[27px] font-[1000] tracking-[-.04em]">A tua DM</h1><p className="text-[11.5px] font-bold text-dim">Pedidos e conversas, no mesmo sítio.</p></div><HeaderActions /></div><input type="search" aria-label="Procurar conversas" placeholder="Procurar conversa ou pedido" value={search} onChange={event => setSearch(event.target.value)} className="v4-field !rounded-full" /><div className="mt-3 flex gap-1.5">{['Todas', 'A responder', 'Mensagens grátis'].map(value => <Chip key={value} selected={filter === value} onClick={() => setFilter(value)}>{value}</Chip>)}</div></>}>
    {!ready || orders.loading ? <ACarregar /> : !userId ? <Vazio titulo="As tuas conversas" texto="Entra para continuar a falar com os criadores." accao={<LinkAction href="/entrar?next=%2Fconversas">Entrar</LinkAction>} /> : orders.error ? <LoadError message={orders.error} retry={orders.retry} /> : <div className="v4-rise mx-auto w-full max-w-5xl space-y-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">{filter !== 'Mensagens grátis' && <section><SectionHeading>Com pedidos · {active.length}</SectionHeading><ConversationList deals={active} />{!!closed.length && <details className="mt-4"><summary className="cursor-pointer text-xs font-[900] text-dim">Concluídos e encerrados · {closed.length}</summary><ConversationList deals={closed} /></details>}</section>}{filter !== 'A responder' && <section><SectionHeading>Mensagens grátis</SectionHeading><DirectThreads search={search} /></section>}</div>}
    <Link href="/descobrir" className="mt-5 block text-center text-xs font-[900] text-lime-text">Começar uma nova conversa ↗</Link>
  </Screen>;
}
