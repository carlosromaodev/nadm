'use client';

import Link from 'next/link';
import { Suspense, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Screen } from './screen';
import { ACarregar } from './states';
import { Chip, DealRow, LinkAction, LoadError } from './viewer-ui';
import { ProgressAvatar, SectionHeading, ThemeToggle } from './design-v4';
import { Flor } from './flor';
import { Icon } from './icon';
import { api, type Deal } from '@/lib/api';
import { useBuyerDeals, useLocalSelection, useResource, type ContentItem, type DirectConversation, type FeedItem } from '@/lib/viewer-data';
import { useSession } from '@/lib/session';
import { readWatchProgress, type WatchProgress } from '@/lib/watch-progress';
import { estadoVisual } from '@/lib/deal-state';
import './buyer-fidelity.css';

type BuyerTab = 'biblioteca' | 'pedidos' | 'conversas';
type LibraryFilter = 'Tudo' | 'Publicações' | 'Playlists' | 'Bilhetes' | 'Pedidos' | 'Adesões' | 'Guardados';
const FILTERS: LibraryFilter[] = ['Tudo', 'Publicações', 'Playlists', 'Bilhetes', 'Pedidos', 'Adesões', 'Guardados'];

export function BuyerLibrary() {
  return <Suspense fallback={<ACarregar />}><Library /></Suspense>;
}

function Library() {
  const search = useSearchParams();
  const router = useRouter();
  const { ready, userId } = useSession();
  const requestedTab = search.get('tab');
  const tab: BuyerTab = requestedTab === 'pedidos' || requestedTab === 'conversas' ? requestedTab : 'biblioteca';
  const detailed = tab === 'biblioteca' && search.get('view') === 'biblioteca';
  const orders = useBuyerDeals();
  const library = useResource<{ items: FeedItem[] }>(ready && userId ? '/library' : null, userId);
  const direct = useResource<{ data: DirectConversation[] }>(ready && userId && tab === 'conversas' ? '/direct-conversations' : null, userId);
  const saved = useLocalSelection('saved-content');
  const [bookmarks, setBookmarks] = useState<FeedItem[]>([]);
  const [bookmarkError, setBookmarkError] = useState(false);
  const [filter, setFilter] = useState<LibraryFilter>('Tudo');
  const [progress, setProgress] = useState<WatchProgress | null>(null);

  useEffect(() => { setProgress(readWatchProgress(userId)); }, [userId]);
  const keys = saved.values.join(',');
  useEffect(() => {
    let live = true;
    setBookmarks([]);
    setBookmarkError(false);
    void Promise.all(saved.values.map(async key => {
      const [handle, id] = key.split('/');
      if (!handle || !id) return null;
      try {
        const item = await api<ContentItem>(`/profiles/${encodeURIComponent(handle)}/content/${encodeURIComponent(id)}`, { actorUserId: userId });
        return { ...item, creator: { id: handle, handle, displayName: '@' + handle } } as FeedItem;
      } catch {
        if (live) setBookmarkError(true);
        return null;
      }
    })).then(items => { if (live) setBookmarks(items.filter((item): item is FeedItem => item !== null)); });
    return () => { live = false; };
    // The serialised keys identify this browser-local selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys, userId]);

  const deals = orders.data?.data ?? [];
  const delivered = deals.filter(deal => deal.offer.kind !== 'CONTENT_UNLOCK' && ['DELIVERED', 'APPROVED', 'PAID'].includes(deal.status));
  const owned = library.data?.items ?? [];
  const content = filter === 'Guardados' ? bookmarks : owned.filter(item => filter === 'Tudo' || filter === 'Publicações' && item.kind !== 'PLAYLIST' || filter === 'Playlists' && item.kind === 'PLAYLIST');
  const showDeliveries = filter === 'Tudo' || filter === 'Pedidos';
  const resume = progress && ['Tudo', 'Playlists'].includes(filter)
    ? owned.find(item => item.id === progress.contentId && item.creator.handle === progress.handle && item.access === 'GRANTED' && item.kind === 'PLAYLIST' && progress.seconds < progress.duration - 3)
    : undefined;
  const visibleCount = owned.length + delivered.length;

  const header = detailed ? <div className="buyer-detail-header">
    <div className="buyer-detail-title-row"><div><h1>Biblioteca</h1><p className="algarismos">{visibleCount === 0 ? 'O que desbloqueares aparece aqui' : `${visibleCount} ${visibleCount === 1 ? 'item disponível' : 'itens disponíveis'}`}</p></div><Link href="/meu" className="buyer-back-pill"><Icon name="back" className="size-3.5" /> O que é meu</Link></div>
    <div className="buyer-filters rolo" role="group" aria-label="Filtrar biblioteca">{FILTERS.map(value => <Chip key={value} selected={filter === value} onClick={() => setFilter(value)}>{value}{value === 'Publicações' && owned.length ? ` · ${owned.filter(item => item.kind !== 'PLAYLIST').length}` : value === 'Playlists' && owned.length ? ` · ${owned.filter(item => item.kind === 'PLAYLIST').length}` : value === 'Pedidos' && delivered.length ? ` · ${delivered.length}` : ''}</Chip>)}</div>
  </div> : <div className="buyer-main-header">
    <div className="buyer-title-row"><h1>O que é meu</h1><div className="buyer-header-actions"><ThemeToggle /><Link href="/definicoes" aria-label="Definições" className="icon-button"><Icon name="settings" className="size-[17px]" /></Link></div></div>
    <div className="buyer-tabs" role="tablist" aria-label="O que é meu" style={{ '--buyer-tab': tab === 'biblioteca' ? 0 : tab === 'pedidos' ? 1 : 2 } as CSSProperties}>
      <span className="buyer-tab-indicator" aria-hidden="true" />
      {([['biblioteca', 'Biblioteca'], ['pedidos', 'Pedidos'], ['conversas', 'Conversas']] as const).map(([value, label]) => <button key={value} type="button" role="tab" aria-selected={tab === value} aria-controls={`buyer-panel-${value}`} onClick={() => router.replace(value === 'biblioteca' ? '/meu' : `/meu?tab=${value}`, { scroll: false })}>{label}</button>)}
    </div>
  </div>;

  return <Screen header={header} contentClassName="buyer-page !pt-1">
    {!ready ? <ACarregar /> : !userId ? <BuyerEmpty title="O teu espaço está aqui" text="Entra para ver os teus conteúdos, pedidos e conversas." action={<LinkAction href="/entrar?next=%2Fmeu">Entrar</LinkAction>} />
      : tab === 'pedidos' ? <div key="pedidos" id="buyer-panel-pedidos" role="tabpanel" className="buyer-panel">{orders.loading ? <ACarregar /> : orders.error ? <LoadError message={orders.error} retry={orders.retry} /> : deals.length ? <div className="buyer-order-list">{deals.map(deal => <DealRow key={deal.id} deal={deal} />)}</div> : <BuyerEmpty title="Ainda não fizeste pedidos" text="Quando fizeres um pedido, o pagamento, a conversa e a entrega aparecem aqui." action={<LinkAction href="/descobrir">Descobrir criadores</LinkAction>} />}</div>
      : tab === 'conversas' ? <div key="conversas" id="buyer-panel-conversas" role="tabpanel" className="buyer-panel"><BuyerConversations direct={direct} deals={deals} userId={userId} /></div>
      : detailed ? <div key={`detalhe-${filter}`} id="buyer-panel-biblioteca" role="tabpanel" className="buyer-panel buyer-detailed">
          {filter === 'Guardados' && <p className="buyer-inline-note">Ligações guardadas neste navegador. Não são downloads; o servidor confirma o acesso ao abrir.</p>}
          {filter === 'Guardados' && bookmarkError && <p role="status" className="buyer-inline-note">Algumas ligações guardadas deixaram de estar disponíveis.</p>}
          {filter === 'Bilhetes' || filter === 'Adesões' ? <BuyerEmpty title={filter === 'Bilhetes' ? 'Bilhetes ainda indisponíveis' : 'Adesões ainda indisponíveis'} text={filter === 'Bilhetes' ? 'A bilheteira e os códigos de entrada ainda não estão ativos. Não foi feita nenhuma cobrança.' : 'As adesões mensais ainda não estão ativas. Não existem renovações a pagar.'} />
          : <>
            {resume && progress && <ResumeCard item={resume} progress={progress} />}
            {filter !== 'Pedidos' && (library.loading && filter !== 'Guardados' ? <ACarregar /> : library.error && filter !== 'Guardados' ? <LoadError message={library.error} retry={library.retry} /> : <div className="buyer-content-list">{content.map(item => <ContentRow key={item.id} item={item} />)}</div>)}
            {showDeliveries && (orders.loading ? <ACarregar /> : orders.error ? <LoadError message={orders.error} retry={orders.retry} /> : delivered.length > 0 && <section className="buyer-deliveries"><SectionHeading>Entregas dos teus pedidos</SectionHeading><div className="buyer-content-list">{delivered.map(deal => <DeliveryRow key={deal.id} deal={deal} />)}</div></section>)}
            {!library.loading && !orders.loading && !library.error && !orders.error && !content.length && (!showDeliveries || !delivered.length) && <BuyerEmpty title={filter === 'Guardados' ? 'Ainda não tens ligações guardadas' : 'Ainda não tens nada na biblioteca'} text={filter === 'Guardados' ? 'Guarda publicações para voltares a encontrá-las neste navegador.' : 'O conteúdo desbloqueado e as entregas dos teus pedidos aparecem aqui quando estiverem disponíveis.'} action={<LinkAction href="/descobrir">Descobrir criadores</LinkAction>} />}
          </>}
        </div>
      : <div key="biblioteca" id="buyer-panel-biblioteca" role="tabpanel" className="buyer-panel buyer-overview">
          {library.loading || orders.loading ? <ACarregar /> : library.error ? <LoadError message={library.error} retry={library.retry} /> : orders.error ? <LoadError message={orders.error} retry={orders.retry} /> : visibleCount ? <><div className="buyer-overview-list">{owned.slice(0, 4).map(item => <CompactContentRow key={item.id} item={item} />)}{delivered.slice(0, Math.max(0, 4 - owned.length)).map(deal => <CompactDeliveryRow key={deal.id} deal={deal} />)}</div><Link href="/meu?view=biblioteca" className="buyer-expand-link">Ver biblioteca completa <Icon name="arrow" className="size-4" /></Link></> : <BuyerEmpty title="Ainda não compraste nada" text="Os conteúdos que desbloqueares e as entregas dos teus pedidos ficam reunidos aqui." action={<LinkAction href="/descobrir">Descobrir criadores</LinkAction>} />}
        </div>}
  </Screen>;
}

function BuyerEmpty({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return <div className="buyer-empty"><Flor className="buyer-empty-flower" fill="var(--color-lime-text)" /><h2>{title}</h2><p>{text}</p>{action}</div>;
}

function contentHref(item: FeedItem) { return `/${item.creator.handle}/${item.kind === 'PLAYLIST' ? 'playlist' : 'p'}/${item.id}`; }
function contentLabel(item: FeedItem) { return item.kind === 'PLAYLIST' ? 'Playlist' : item.kind === 'VIDEO' ? 'Vídeo' : 'Publicação'; }

function CompactContentRow({ item }: { item: FeedItem }) {
  return <Link href={contentHref(item)} className="buyer-compact-row"><span className="buyer-compact-thumb">{item.coverUrl ? <img src={item.coverUrl} alt="" /> : <Icon name={item.kind === 'PLAYLIST' ? 'video' : 'book'} className="size-5" />}</span><span className="buyer-compact-copy"><b>{item.title || item.caption || 'Publicação'}</b><small>{item.creator.displayName} · {contentLabel(item)}</small></span><span className="buyer-compact-badge">{item.access === 'GRANTED' ? 'Desbloqueado' : 'Ver acesso'}</span></Link>;
}

function CompactDeliveryRow({ deal }: { deal: Deal }) {
  return <Link href={`/deals/${deal.id}/entrega`} className="buyer-compact-row"><span className="buyer-compact-thumb"><Icon name="inbox" className="size-5" /></span><span className="buyer-compact-copy"><b>{deal.offer.title}</b><small>{deal.reference} · Pedido</small></span><span className="buyer-compact-badge">{deal.status === 'DELIVERED' ? 'Por aprovar' : 'Entregue'}</span></Link>;
}

function ResumeCard({ item, progress }: { item: FeedItem; progress: WatchProgress }) {
  const percentage = Math.max(0, Math.min(100, progress.seconds / progress.duration * 100));
  return <Link href={contentHref(item)} className="buyer-resume"><span className="buyer-resume-art">{item.coverUrl ? <img src={item.coverUrl} alt="" /> : <Flor className="size-36 opacity-25" fill="var(--color-lime)" />}</span><span className="buyer-resume-shade" /><span className="buyer-resume-tag">Continuar a ver</span><span className="buyer-resume-play" aria-hidden="true"><span /></span><span className="buyer-resume-copy"><b>{item.title || item.caption || 'A tua playlist'}</b><small>{item.creator.displayName} · posição guardada neste aparelho</small><span className="buyer-progress" role="progressbar" aria-label="Progresso de visualização" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percentage)}><span style={{ width: `${percentage}%` }} /></span></span></Link>;
}

function ContentRow({ item }: { item: FeedItem }) {
  return <Link href={contentHref(item)} className="buyer-library-row"><span className="buyer-library-thumb">{item.coverUrl ? <img src={item.coverUrl} alt="" /> : <Icon name={item.kind === 'PLAYLIST' ? 'video' : 'book'} className="size-6" />}<small>{contentLabel(item)}</small></span><span className="buyer-library-copy"><b>{item.title || item.caption || 'Publicação'}</b><small>{item.creator.displayName}</small><span>{item.access === 'GRANTED' ? 'Acesso confirmado' : 'Acesso por confirmar'}</span></span><span className="buyer-library-action">{item.access === 'GRANTED' ? 'Abrir' : 'Ver'}</span></Link>;
}

function DeliveryRow({ deal }: { deal: Deal }) {
  return <Link href={`/deals/${deal.id}/entrega`} className="buyer-library-row"><span className="buyer-library-thumb"><Icon name="inbox" className="size-6" /><small>Pedido</small></span><span className="buyer-library-copy"><b>{deal.offer.title}</b><small>{deal.reference}</small><span>{deal.status === 'DELIVERED' ? 'Entrega à tua aprovação' : 'Entrega aprovada'}</span></span><span className="buyer-library-action">Ver</span></Link>;
}

function BuyerConversations({ direct, deals, userId }: { direct: ReturnType<typeof useResource<{ data: DirectConversation[] }>>; deals: Deal[]; userId: string }) {
  const threads = direct.data?.data ?? [];
  if (direct.loading) return <ACarregar />;
  return <div className="buyer-conversations">{direct.error && <LoadError message={direct.error} retry={direct.retry} />}{threads.length > 0 && <section><SectionHeading>Mensagens diretas</SectionHeading><div className="buyer-thread-list">{[...threads].sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? '')).map(thread => <DirectRow key={thread.id ?? `${thread.creator?.id}-${thread.buyer?.id}`} thread={thread} userId={userId} />)}</div></section>}{deals.length > 0 && <section><SectionHeading>Conversas de pedidos</SectionHeading><ConversationList deals={deals} /></section>}{!direct.error && !threads.length && !deals.length && <BuyerEmpty title="Ainda sem conversas" text="As mensagens diretas e as conversas dos teus pedidos aparecem aqui." action={<LinkAction href="/descobrir">Descobrir criadores</LinkAction>} />}</div>;
}

function DirectRow({ thread, userId }: { thread: DirectConversation; userId: string }) {
  const counterpart = thread.viewerRole === 'creator' ? thread.buyer?.displayName : thread.creator?.displayName;
  const name = counterpart ?? 'Conversa';
  const latest = thread.messages.at(-1);
  const unread = thread.messages.filter(message => message.senderUserId !== userId && !message.readAt).length;
  return <Link href={thread.id ? `/conversas/${thread.id}` : '/conversas'} className="buyer-thread-row"><ProgressAvatar name={name} url={thread.viewerRole === 'buyer' ? thread.creator?.avatarUrl : null} /><span className="buyer-thread-copy"><b>{name}</b><small>{latest?.body ?? 'Abrir conversa'}</small></span><span className="buyer-thread-meta"><small>{thread.lastMessageAt ? new Date(thread.lastMessageAt).toLocaleDateString('pt-AO', { day: 'numeric', month: 'short' }) : ''}</small>{unread > 0 && <b className="algarismos" aria-label={`${unread} mensagens por ler`}>{unread}</b>}</span></Link>;
}

export function ConversationList({ deals }: { deals: Deal[] }) {
  if (!deals.length) return <BuyerEmpty title="Sem pedidos nesta lista" text="Quando tiveres um pedido, a conversa e o progresso aparecem aqui." />;
  return <div className="buyer-thread-list">{[...deals].sort((a, b) => (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt)).map(deal => <Link key={deal.id} href={`/deals/${deal.id}`} className="buyer-thread-row"><ProgressAvatar name={deal.offer.title} waiting={['PROPOSED', 'COUNTER_OFFERED', 'DELIVERED'].includes(deal.status)} /><span className="buyer-thread-copy"><b>{deal.offer.title}</b><small>{deal.reference} · {estadoVisual(deal.status, deal.escrowStatus).etiqueta}</small></span><span className="buyer-thread-meta"><small>{new Date(deal.lastMessageAt ?? deal.createdAt).toLocaleDateString('pt-AO', { day: 'numeric', month: 'short' })}</small></span></Link>)}</div>;
}
