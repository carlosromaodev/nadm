'use client';

import Link from 'next/link';
import { useState, type CSSProperties } from 'react';
import { ContentLike } from '@/components/content-like';
import { AppSheet } from '@/components/app-sheet';
import { MimoButton } from '@/components/mimo-sheet';
import { Flor } from '@/components/flor';
import { DealJourney, HeaderActions, ProgressAvatar } from '@/components/design-v4';
import { DesktopViewerHeader } from '@/components/desktop-v7';
import { Icon } from '@/components/icon';
import { Screen } from '@/components/screen';
import { ACarregar } from '@/components/states';
import { Rotulo, Vazio } from '@/components/ui';
import { Avatar, Chip, LinkAction, LoadError } from '@/components/viewer-ui';
import { formatMoney } from '@/lib/money';
import { useBuyerDeals, useCreatorFeed, useLocalSelection, useResource, profileOfferHref, type FeedItem, type ViewerProfile } from '@/lib/viewer-data';

type Filter = 'all' | 'orders' | 'free' | 'unfollowed';

export default function HomePage() {
  const orders = useBuyerDeals();
  const discovery = useResource<{ profiles: ViewerProfile[] }>('/profiles');
  const following = useLocalSelection('following');
  const allProfiles = discovery.data?.profiles ?? [];
  const followedProfiles = allProfiles.filter(profile => following.values.includes(profile.handle));
  const feed = useCreatorFeed(followedProfiles.length ? followedProfiles : allProfiles);
  const [filter, setFilter] = useState<Filter>('all');
  const active = (orders.data?.data ?? []).filter(deal => !['PAID', 'DECLINED', 'REFUNDED', 'EXPIRED'].includes(deal.status));
  const visibleFeed = feed.data.filter(item => filter !== 'free' || item.visibility === 'PUBLIC');
  const featured = allProfiles.filter(profile => profile.availabilityStatus === 'AVAILABLE' && profile.offers.some(offer => !['MEMBERSHIP', 'CONTENT_UNLOCK'].includes(offer.kind))).slice(0, 6);
  const unfollowed = allProfiles.filter(profile => !following.values.includes(profile.handle));

  return <Screen contentClassName="home-v4 v7-viewer-home">
    <DesktopViewerHeader activeDeals={active.length} />
    <section className="home-v4-top v4-rise">
      <span className="home-watermark" aria-hidden="true"><Flor fill="currentColor" /></span>
      <header className="relative flex items-center justify-between gap-3"><Link href="/inicio" aria-label="NaDM início" className="flex items-center gap-[9px] text-[18px] font-[1000] tracking-[-.05em]"><Flor className="size-6" />NaDM</Link><HeaderActions search /></header>
      <div className="relative mt-5"><p className="text-[12px] font-extrabold text-dim">O teu espaço, à tua maneira</p><h1 className="mt-[5px] max-w-[15ch] text-[27px] leading-[1.12] font-[1000] tracking-[-.045em]">{active[0]?.status === 'DELIVERED' ? 'A tua entrega já está à tua espera.' : active[0] ? 'O teu próximo pedido está a caminho.' : 'Quem queres ouvir primeiro?'}</h1></div>
      {!!allProfiles.length && <div className="rolo home-avatars v4-stagger">{(followedProfiles.length ? followedProfiles : allProfiles).slice(0, 10).map((profile, index) => <Link key={profile.id} href={`/${profile.handle}`} style={{ '--item-index': index } as CSSProperties} className="flex w-[64px] shrink-0 flex-col items-center gap-1.5"><ProgressAvatar name={profile.displayName} url={profile.avatarUrl} waiting={profile.availabilityStatus !== 'AVAILABLE'} /><span className="w-full truncate text-center text-[11px] font-[900]">{profile.displayName.split(' ')[0]}</span><span className="-mt-1 whitespace-nowrap text-[9.5px] font-extrabold text-dim">{profile.availabilityStatus === 'AVAILABLE' ? 'A aceitar' : profile.availabilityStatus === 'PAUSED' ? 'Em pausa' : 'Sem vagas'}</span></Link>)}</div>}
    </section>

    <div className="home-v4-columns">
      <div className="min-w-0 v4-rise">
        {active[0] && <div className="mb-5"><DealJourney deal={active[0]} /></div>}
        {featured.length > 0 && <section className="mb-5"><div className="home-section-heading"><span className="size-2 rounded-full bg-lime" /><Rotulo>Disponíveis agora</Rotulo><span className="flex-1 border-t border-line" /><Link href="/descobrir" className="text-[10.5px] font-[900] text-lime-text">Explorar</Link></div><div className="rolo home-offers v4-stagger">{featured.map((profile, index) => { const offer = profile.offers.find(offer => !['MEMBERSHIP', 'CONTENT_UNLOCK'].includes(offer.kind))!; return <Link key={profile.id} href={profileOfferHref(profile.handle, offer)} className="home-offer v4-hover" style={{ '--item-index': index } as CSSProperties}><span className="relative flex aspect-[16/10] items-center justify-center overflow-hidden bg-surface2">{profile.avatarUrl ? <img src={profile.avatarUrl} alt="" className="size-full object-cover" /> : <Flor className="size-12 opacity-35" />}<span className="absolute top-2 left-2 flex items-center gap-1.5 rounded-full bg-bg/85 px-2 py-1 text-[9px] font-[1000]"><i className="size-2 rounded-full bg-lime" />A aceitar</span></span><span className="block px-3 pt-[11px] pb-3"><b className="block truncate text-[12.5px] font-[900]">{profile.displayName}</b><span className="mt-0.5 block truncate text-[10.5px] font-bold text-dim">{offer.title} · {offer.slaHours}h</span><span className="mt-[9px] flex items-center justify-between"><b className="algarismos text-[14px] font-[1000]">{formatMoney(offer.price)}</b><span className="flex size-7 items-center justify-center rounded-full bg-lime text-lime-ink"><Icon name="arrow" className="size-[13px]" /></span></span></span></Link>; })}</div></section>}
      </div>

      <section className="home-feed min-w-0">
        <div className="home-section-heading"><Rotulo>{followedProfiles.length ? 'De quem segues' : 'De quem te inspira'}</Rotulo><span className="flex-1 border-t border-line" /></div>
        <div className="rolo home-filters"><Chip selected={filter === 'all'} onClick={() => setFilter('all')}>Tudo</Chip><Chip selected={filter === 'orders'} onClick={() => setFilter('orders')}>Com pedidos</Chip><Chip selected={filter === 'free'} onClick={() => setFilter('free')}>Só grátis</Chip><Chip selected={filter === 'unfollowed'} onClick={() => setFilter('unfollowed')}>Sem seguir</Chip></div>
        <div key={filter} className="v4-rise">
          {filter === 'orders' ? orders.error ? <LoadError message={orders.error} retry={orders.retry} /> : orders.loading ? <ACarregar /> : active.length ? <div className="space-y-3">{active.map(deal => <DealJourney key={deal.id} deal={deal} />)}</div> : <Vazio titulo="Não tens pedidos em curso" texto="Os próximos pedidos aparecem aqui com a conversa e o prazo." accao={<LinkAction href="/descobrir">Descobrir criadores</LinkAction>} />
          : filter === 'unfollowed' ? unfollowed.length ? <div className="space-y-2 v4-stagger">{unfollowed.map((profile, index) => <Link key={profile.id} href={`/${profile.handle}`} className="v4-hover flex items-center gap-3 rounded-[22px] border border-line bg-surface p-3" style={{ '--item-index': Math.min(index, 8) } as CSSProperties}><Avatar name={profile.displayName} url={profile.avatarUrl} /><span className="min-w-0 flex-1"><b className="block truncate text-[14px]">{profile.displayName}</b><span className="block truncate text-[11px] font-bold text-dim">{[profile.category, profile.location].filter(Boolean).join(' · ')}</span></span><Icon name="arrow" className="size-4 text-dim" /></Link>)}</div> : <Vazio titulo="Já segues todos" texto="Quando entrarem novos criadores, aparecem aqui." />
          : discovery.error ? <LoadError message={discovery.error} retry={discovery.retry} /> : discovery.loading || feed.loading ? <ACarregar /> : visibleFeed.length ? <div className="home-posts v4-stagger">{visibleFeed.map((item, index) => <FeedCard key={item.id} item={item} index={index} following={following.values.includes(item.creator.handle)} onFollow={() => following.toggle(item.creator.handle)} />)}</div> : <Vazio titulo="Ainda sem conteúdo" texto="As próximas publicações dos criadores vão aparecer aqui." accao={<LinkAction href="/descobrir">Descobrir criadores</LinkAction>} />}
        </div>
      </section>
    </div>
  </Screen>;
}

function FeedCard({ item, index, following, onFollow }: { item: FeedItem; index: number; following: boolean; onFollow: () => void }) {
  const [more, setMore] = useState(false);
  const locked = item.access === 'LOCKED';
  const href = `/${item.creator.handle}/${item.kind === 'PLAYLIST' ? 'playlist' : 'p'}/${item.id}`;
  const kind = item.kind === 'PLAYLIST' ? 'Playlist' : item.kind === 'VIDEO' ? 'Vídeo' : item.kind === 'ALBUM' ? 'Álbum' : 'Foto';
  return <article className="home-post" style={{ '--item-index': Math.min(index, 6) } as CSSProperties}>
    <div className="home-post-media">
      <Link href={href} aria-label={`Abrir ${item.title || item.caption || kind}`} className="home-post-cover">{item.coverUrl ? <img src={item.coverUrl} alt="" className={locked ? 'locked' : ''} /> : <Flor className="size-24 opacity-20" />}{locked ? <span className="home-post-lock"><span><Icon name="lock" className="size-[21px]" /></span><b>{item.visibility === 'MEMBERS' ? 'Só para membros' : 'Só na DM'}</b></span> : item.kind === 'VIDEO' || item.kind === 'PLAYLIST' ? <span className="home-post-play" aria-hidden="true"><svg viewBox="0 0 24 24" className="size-6"><path d="m8 5 11 7-11 7Z" fill="currentColor" /></svg></span> : null}</Link>
      <div className="home-post-header"><Link href={`/${item.creator.handle}`} aria-label={`Ver perfil de ${item.creator.displayName}`} className="home-post-avatar"><Avatar name={item.creator.displayName} url={item.creator.avatarUrl} /></Link><Link href={`/${item.creator.handle}`} className="min-w-0 flex-1"><b className="block truncate text-[13px] font-[1000]">{item.creator.displayName}</b><span className="mt-px block text-[10.5px] font-extrabold opacity-80">{new Date(item.publishedAt).toLocaleDateString('pt-AO', { day: 'numeric', month: 'short' })}</span></Link><span className={`home-post-tag ${locked ? 'paid' : ''}`}>{locked && item.kind === 'PHOTO' ? 'Foto paga' : kind}</span><button aria-label="Mais opções" aria-expanded={more} onClick={() => setMore(value => !value)} className="home-post-more"><Icon name="more" className="size-4" /></button></div>
      {more && <AppSheet title="Opções da publicação" onClose={() => setMore(false)}><div className="home-more-identity"><Avatar name={item.creator.displayName} url={item.creator.avatarUrl} /><span><b>{item.creator.displayName}</b><small>nadm.ao/{item.creator.handle}</small></span></div><div className="home-more-actions"><Link href={`/${item.creator.handle}`} onClick={() => setMore(false)}><Icon name="user" className="size-[17px]" />Ver perfil</Link><Link href={`/${item.creator.handle}/partilhar`} onClick={() => setMore(false)}><Icon name="share" className="size-[17px]" />Partilhar este perfil</Link><button onClick={() => { onFollow(); setMore(false); }}><Icon name="user" className="size-[17px]" />{following ? 'Deixar de seguir' : 'Seguir criador'}</button><button disabled title="Ainda indisponível: esta acção precisa de suporte no servidor" className="opacity-50"><Icon name="shield" className="size-[17px]" />Silenciar por 30 dias · indisponível</button><button disabled title="Ainda indisponível: esta acção precisa de suporte no servidor" className="opacity-50 text-danger"><Icon name="shield" className="size-[17px]" />Denunciar ou bloquear · indisponível</button></div></AppSheet>}
    </div>
    <div className="home-post-actions"><div className="home-post-reactions"><ContentLike contentId={item.id} /><Link href={href} className="reaction-link" aria-label="Abrir publicação"><Icon name="chat" className="size-4" /></Link><Link href={`/${item.creator.handle}/partilhar`} className="reaction-link" aria-label="Partilhar perfil"><Icon name="share" className="size-4" /></Link></div><MimoButton name={item.creator.displayName} subject={item.kind === 'VIDEO' ? 'video' : 'foto'} /></div>
    <div className="home-post-bubbles">{(item.caption || item.title) && <p>{item.caption || item.title}</p>}<Link href={href} className={`home-post-cta ${locked ? 'paid' : ''}`}><b>{locked ? item.visibility === 'MEMBERS' ? 'Ver publicação de membros' : 'Desbloquear publicação' : item.kind === 'VIDEO' ? 'Ver vídeo' : item.kind === 'PLAYLIST' ? 'Ver playlist' : 'Ver publicação'}</b><span>{locked ? item.price ? formatMoney(item.price) : 'Só membros' : 'grátis'}</span></Link></div>
  </article>;
}
