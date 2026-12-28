'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { ContentLike } from '@/components/content-like';
import { SocialReachDetails } from '@/components/social-accounts';
import { totalFollowers, formatFollowers, SOCIAL_NETWORKS, type SocialAccount, type SocialAccountsResponse , type SocialPlatform } from '@/lib/social-accounts';
import { Flor } from '@/components/flor';
import { Icon } from '@/components/icon';
import { Screen } from '@/components/screen';
import { ACarregar } from '@/components/states';
import { Rotulo, Vazio } from '@/components/ui';
import { Avatar, BellLink, LinkAction, LoadError } from '@/components/viewer-ui';
import { MIMO_CHIPS } from '@/lib/mimo';
import { estimativaDaCompra, formatMoney } from '@/lib/money';
import { useSession } from '@/lib/session';
import { profileOfferHref, useLocalSelection, useResource, type ContentItem, type ViewerProfile } from '@/lib/viewer-data';

type Tab = 'conteudo' | 'contratar' | 'reputacao';
interface PublicReview { id: string; rating: number; body: string | null; publishedAt: string }
/**
 * Uma cor por rede no anel de alcance. São oito: sem entrada para todas, o anel
 * ficava com fatias transparentes e o total deixava de bater certo com o desenho.
 */
const NETWORK_COLORS: Record<SocialPlatform, string> = {
  instagram: 'var(--color-lime)',
  tiktok: 'var(--color-amber)',
  facebook: 'color-mix(in oklch, var(--color-lime) 45%, var(--color-surface2))',
  youtube: 'var(--color-danger)',
  x: 'var(--color-ink)',
  linkedin: 'color-mix(in oklch, var(--color-lime-text) 55%, var(--color-dim))',
  twitch: 'color-mix(in oklch, var(--color-amber) 55%, var(--color-dim))',
  threads: 'var(--color-dim)',
};

function reachRing(accounts: SocialAccount[]): CSSProperties {
  const counted = accounts.filter(account => account.status !== 'DISCONNECTED' && account.followers !== null && BigInt(account.followers) > 0n);
  const total = totalFollowers(counted);
  if (!total) return { background: 'var(--color-line)' };
  let cumulative = 0n;
  const stops = counted.map(account => {
    const start = Number(cumulative * 10000n / total) / 100;
    cumulative += BigInt(account.followers!);
    const end = Number(cumulative * 10000n / total) / 100;
    const gap = Math.min(.9, (end - start) / 4);
    return `${NETWORK_COLORS[account.platform]} ${start}% ${end - gap}%, transparent ${end - gap}% ${end}%`;
  });
  return { background: `conic-gradient(from -90deg, ${stops.join(', ')})` };
}

function compactFollowers(value: string): string {
  const count = BigInt(value);
  if (count < 1000n) return formatFollowers(count);
  const unit = count >= 1000000n ? 1000000n : 1000n;
  const tenths = count * 10n / unit;
  return `${tenths / 10n}${tenths % 10n ? `,${tenths % 10n}` : ''} ${unit === 1000n ? 'mil' : 'M'}`;
}

function ReachSummary({ accounts }: { accounts: SocialAccount[] }) {
  const visible = SOCIAL_NETWORKS.flatMap(network => accounts.filter(account => account.platform === network.key && account.status !== 'DISCONNECTED'));
  const counted = visible.filter(account => account.followers !== null);
  return <><span className="profile-reach-bar" aria-hidden="true">{counted.length ? counted.map((account, index) => <i key={account.platform} style={{ flexGrow: account.followers ?? '0', background: NETWORK_COLORS[account.platform], '--network-index': index } as CSSProperties} />) : <i />}</span><span className="profile-network-counts">{visible.length ? visible.map(account => <span key={account.platform} title={`${SOCIAL_NETWORKS.find(network => network.key === account.platform)?.label}: ${account.followers === null ? 'contagem indisponível' : formatFollowers(account.followers) + ' seguidores'}`}><Icon name={account.platform} className="size-[13px]" /><b className="algarismos">{account.followers === null ? '—' : compactFollowers(account.followers)}</b></span>) : <span className="text-dim">Redes por ligar</span>}</span></>;
}

export default function ProfilePage() {
  const { handle } = useParams<{ handle: string }>();
  const { userId, ready } = useSession();
  const profile = useResource<ViewerProfile>(`/profiles/${encodeURIComponent(handle)}`);
  const mine = useResource<ViewerProfile>(ready && userId ? '/profiles/me' : null, userId);
  const content = useResource<{ items: ContentItem[] }>(`/profiles/${encodeURIComponent(handle)}/content`, userId);
  const reputation = useResource<{ data: PublicReview[] }>(`/profiles/${encodeURIComponent(handle)}/reviews`);
  const social = useResource<SocialAccountsResponse>(`/profiles/${encodeURIComponent(handle)}/social-accounts`);
  const followed = useLocalSelection('following');
  const [chosenTab, setTab] = useState<Tab | null>(null);
  const [followNote, setFollowNote] = useState(false);
  const [reachOpen, setReachOpen] = useState(false);
  const own = mine.data?.handle === handle;
  const socialAccounts = social.data?.accounts ?? [];
  const followers = totalFollowers(socialAccounts);

  if (profile.error) return <Screen><LoadError title={profile.status === 404 ? 'Perfil não encontrado' : undefined} message={profile.status === 404 ? 'Esta ligação não corresponde a um perfil publicado.' : profile.error} retry={profile.status === 404 ? undefined : profile.retry} /><LinkAction href="/descobrir" className="w-full">Descobrir criadores</LinkAction></Screen>;
  if (!profile.data) return <ACarregar />;
  const creator = profile.data;
  const tabNames = { content: ['conteudo', 'Conteúdo'], offers: ['contratar', 'Contratar'], reputation: ['reputacao', 'Reputação'] } as const;
  const tabs = (creator.tabOrder ?? ['content', 'offers', 'reputation']).map(key => tabNames[key]);
  const tab = chosenTab ?? tabs[0][0];
  const available = creator.availabilityStatus === 'AVAILABLE';
  const items = content.data?.items ?? [];
  const publications = items.filter(item => item.kind !== 'PLAYLIST');
  const playlists = items.filter(item => item.kind === 'PLAYLIST');
  const memberOffer = creator.offers.find((offer) => offer.kind === 'MEMBERSHIP');
  const offers = creator.offers.filter((offer) => offer.kind !== 'CONTENT_UNLOCK' && offer.kind !== 'MEMBERSHIP');
  const reviews = reputation.data?.data ?? [];
  const rating = reviews.length ? (reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length).toLocaleString('pt-AO', { maximumFractionDigits: 1 }) : '—';

  return <Screen contentClassName="public-profile-content profile-fidelity" header={<div className="profile-header flex items-center justify-between gap-2"><Link href={own ? '/estudio' : '/inicio'} className="flex min-w-0 items-center gap-2">{own ? <span className="flex h-9 shrink-0 items-center gap-1 rounded-full border border-line bg-surface px-2.5 text-[12px] font-[900]"><Icon name="back" className="size-3.5" />Painel</span> : <Flor className="size-[30px]" />}<span className="min-w-0"><span className={`block whitespace-nowrap leading-none font-[1000] tracking-[-0.05em] ${own ? 'text-[20px] sm:text-[22px]' : 'text-[22px]'}`}>{own ? 'O meu perfil' : 'NaDM'}</span><span className="profile-header-sub mt-1 block truncate text-[9.5px] font-[800] text-dim">{own ? 'é isto que os outros vêem' : `nadm.ao/${creator.handle}`}</span></span></Link><span className="flex shrink-0 items-center gap-[7px]"><BellLink /><Link href={`/${handle}/partilhar`} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-2.5 text-[12px] font-[900]"><Icon name="share" className="size-[14px]" />Partilhar</Link></span></div>}>
    <DesktopProfile visitor={!userId} creator={creator} items={items} offers={offers} memberOffer={memberOffer} rating={rating} reviews={reviews} available={available} own={own} followed={followed.values.includes(handle)} socialAccounts={socialAccounts} socialError={social.error} contentProblem={content.loading ? <ACarregar /> : content.error && content.status !== 404 ? <LoadError message={content.error} retry={content.retry} /> : null} reviewProblem={reputation.loading ? <ACarregar /> : reputation.error ? <LoadError message={reputation.error} retry={reputation.retry} /> : null} onFollow={() => { followed.toggle(handle); setFollowNote(true); }} />
    <div className="profile-mobile-flow v4-rise">
    {!available && <div role="status" className="mb-3 rounded-[22px] border border-line bg-wash p-3.5"><p className="text-[13.5px] font-[900] text-amber">{creator.availabilityStatus === 'PAUSED' ? 'Em pausa' : 'Sem vagas neste momento'}</p><p className="mt-1 text-[12px] font-[700] text-dim">Os pedidos existentes continuam disponíveis. Volta mais tarde para novos pedidos.</p></div>}
    <div className="profile-reach-hero"><span className="profile-reach-avatar"><i className="profile-reach-ring" style={reachRing(socialAccounts)} aria-hidden="true" /><Avatar name={creator.displayName} url={creator.avatarUrl} large />{available && <span aria-label="A aceitar pedidos" className="profile-online" />}</span><div className="min-w-0 flex-1"><Rotulo>Alcance total · {socialAccounts.length ? `${socialAccounts.length} redes` : 'redes sociais'}</Rotulo><div className="profile-reach-total mt-1 flex flex-wrap items-baseline gap-1.5"><b className="algarismos break-all text-[34px] leading-none font-[1000] tracking-[-.05em]">{followers === null ? '—' : formatFollowers(followers)}</b><span className="text-[12px] font-extrabold text-dim">seguidores</span></div><div className="mt-2 flex gap-3.5 text-[11.5px] font-extrabold text-dim"><span><b className="text-ink">{content.data ? items.length : '—'}</b> na NaDM</span><span><b className="text-lime-text">{creator.responseTimeHours ? `${creator.responseTimeHours}h` : '—'}</b> resposta</span></div></div></div>
    <section className="profile-reach-card"><button type="button" aria-expanded={reachOpen} aria-controls="profile-reach-details" onClick={() => setReachOpen(value => !value)}><ReachSummary accounts={socialAccounts} /><Icon name="arrow" className={`reach-chevron size-4 ${reachOpen ? 'open' : ''}`} />{social.error && <span className="mt-2 block text-[11px] font-bold text-dim">Alcance indisponível</span>}</button><div id="profile-reach-details" className="v4-disclosure" data-open={reachOpen} inert={!reachOpen}><div><SocialReachDetails accounts={socialAccounts} own={own} error={social.error} /></div></div></section>
    <div className="profile-identity"><h1 className="algarismos flex items-center gap-2 text-[21px] font-[1000] tracking-[-0.025em]">{creator.displayName}{creator.verified && <span aria-label="Identidade verificada" className="flex size-[17px] items-center justify-center rounded-full bg-lime text-lime-ink"><Icon name="check" className="size-3" /></span>}</h1>
    {creator.bio && <p className="mt-[5px] mb-2.5 text-[13.5px] leading-[1.5] font-[600] text-dim">{creator.bio}</p>}
    <div className="mb-3.5 flex flex-wrap items-center gap-1.5">{[creator.location, creator.category].filter(Boolean).map((tag) => <span key={tag} className="rounded-full border border-line px-[11px] py-[5px] text-[11.5px] font-[800] text-dim">{tag}</span>)}{!own && <button className="follow-toggle rounded-full border border-line px-3 py-2 text-[11.5px] font-[900] text-lime-text" aria-pressed={followed.values.includes(handle)} onClick={() => { followed.toggle(handle); setFollowNote(true); }}>{followed.values.includes(handle) ? 'A seguir ✓' : '+ Seguir'}</button>}</div>{followNote && <p role="status" className="mb-3 text-[12px] font-[700] text-dim">{followed.storageError ? 'Não foi possível guardar a preferência neste navegador.' : 'A tua lista de criadores fica guardada neste dispositivo.'}</p>}</div>
    {own ? <div className="profile-primary-actions mb-4 flex gap-2"><LinkAction href="/estudio/perfil" secondary className="flex-1">Editar perfil</LinkAction><LinkAction href="/estudio/caixa" className="flex-[1.2]"><Icon name="inbox" className="size-[17px]" />Ver a caixa</LinkAction></div> : <>
      <div className="profile-primary-actions mb-4 flex gap-2"><Link href={`/${handle}/membro`} className="flex min-h-12 flex-1 flex-col items-center justify-center rounded-full border-[1.5px] border-lime-text px-2"><span className="text-[14px] font-[900]">Ser membro</span><span className="text-[10px] font-[800] text-dim">{memberOffer ? `${formatMoney(memberOffer.price)}/mês` : 'Ver adesão'}</span></Link><LinkAction href={`/${handle}/dm`} className="flex-[1.2]"><Icon name="chat" className="size-[17px]" />Abrir DM</LinkAction></div>
    </>}
    <section className="profile-trust"><div className="flex items-center gap-[11px]"><span className="relative size-[38px] shrink-0"><Flor className="size-[38px]" /><Icon name={creator.verified ? 'check' : 'shield'} className="absolute top-[11px] left-[11px] size-4 text-lime-ink" /></span><div className="min-w-0 flex-1"><p className="text-[14px] font-[1000] tracking-[-.01em]">{creator.verified ? 'Verificado pela NaDM' : 'Pagamento protegido'}</p><p className="mt-px text-[11px] font-bold text-dim">{creator.verified ? 'Identidade confirmada' : 'Conversa, pedido e entrega juntos.'}</p></div><button onClick={() => setTab('reputacao')} aria-label="Ver avaliações" className="text-right"><b className="algarismos block text-[20px] leading-none font-[1000]">{rating}</b><span className="mt-[3px] block text-[9.5px] font-extrabold text-dim">{reviews.length} avaliações</span></button></div><div className="profile-trust-stats"><span><b>{creator.completedDeals ?? '—'}</b> entregues</span><span><b className="text-lime-text">{offers.length}</b> ofertas</span><span><b>{creator.responseTimeHours ? `${creator.responseTimeHours}h` : '—'}</b> resposta</span></div></section>
    <div className="profile-tabs" aria-label="Secções do perfil" style={{ '--tab-index': tabs.findIndex(([value]) => value === tab) } as CSSProperties}><span aria-hidden="true" className="profile-tab-indicator" />{tabs.map(([value, label]) => <button key={value} aria-pressed={tab === value} onClick={() => setTab(value)}>{label}</button>)}</div>
    <div key={tab} className="profile-tab-content v4-rise">
    {tab === 'conteudo' && <>{content.loading ? <ACarregar /> : content.error && content.status !== 404 ? <LoadError message={content.error} retry={content.retry} /> : items.length ? <><div className="profile-section-caption"><Rotulo>{items.length} publicações</Rotulo><span>{items.filter(item => item.visibility === 'PUBLIC').length} livres</span></div>{publications[0] && <ProfileTile item={publications[0]} handle={handle} featured />}{publications.length > 1 && <div className="profile-tile-grid v4-stagger">{publications.slice(1).map((item, index) => <ProfileTile key={item.id} item={item} handle={handle} index={index} />)}</div>}{playlists.length > 0 && <section className="mt-5"><div className="profile-section-caption"><Rotulo>Playlists</Rotulo><span>{playlists.length} disponíveis</span></div><div className="rolo profile-playlist-roll">{playlists.map((item, index) => <PlaylistCard key={item.id} item={item} handle={handle} index={index} />)}</div></section>}</> : <Vazio titulo="Ainda sem publicações" texto={own ? 'Publica uma fotografia, um vídeo ou uma playlist para começar.' : 'As próximas publicações deste criador vão aparecer aqui.'} accao={own ? <LinkAction href="/estudio/publicar">Primeira publicação</LinkAction> : undefined} />}</>}
    {tab === 'contratar' && <div className="profile-offer-list">{offers.length ? <>{offers.map(offer => <OfferRow key={offer.id} offer={offer} handle={handle} available={available} own={own} />)}{!own && <LinkAction href={`/${handle}/dm`} secondary className="w-full">Ver tudo na DM</LinkAction>}</> : <Vazio titulo="Sem ofertas por agora" texto={own ? 'Cria uma oferta para receber os primeiros pedidos.' : 'Este criador ainda não tem ofertas publicadas.'} accao={own ? <LinkAction href="/estudio/ofertas">Criar oferta</LinkAction> : undefined} />}</div>}
    {tab === 'reputacao' && <>{reputation.loading ? <ACarregar /> : reputation.error ? <LoadError message={reputation.error} retry={reputation.retry} /> : <ReviewList reviews={reviews} rating={rating} completedDeals={creator.completedDeals} />}</>}
    </div>
    {!own && <CreateProfileLink href="/criar-perfil" />}
    </div>
  </Screen>;
}

function DesktopProfile({ visitor, creator, items, offers, memberOffer, rating, reviews, available, own, followed, socialAccounts, socialError, contentProblem, reviewProblem, onFollow }: { visitor: boolean; creator: ViewerProfile; items: ContentItem[]; offers: ViewerProfile['offers']; memberOffer?: ViewerProfile['offers'][number]; rating: string; reviews: PublicReview[]; available: boolean; own: boolean; followed: boolean; socialAccounts: SocialAccount[]; socialError: string | null; contentProblem: ReactNode; reviewProblem: ReactNode; onFollow: () => void }) {
  const publications = items.filter(item => item.kind !== 'PLAYLIST');
  const playlists = items.filter(item => item.kind === 'PLAYLIST');
  const total = totalFollowers(socialAccounts);
  // Only an already-public publication may supply the hero. No enlarged avatar or stock face.
  const cover = publications.find(item => item.visibility === 'PUBLIC' && item.coverUrl)?.coverUrl;
  return <div className="profile-desktop">
    {visitor && <header className="profile-desktop-top">
      <span className="profile-desktop-brand"><Flor /><b>NaDM</b></span>
      <Link href={`/entrar?next=${encodeURIComponent(`/${creator.handle}`)}`} className="profile-desktop-login">Entrar</Link>
      <Link href="/criar-perfil" className="profile-desktop-signup"><Flor />Criar o meu NaDM</Link>
    </header>}
    <section className="profile-desktop-hero">
      {cover && <img src={cover} alt="" />}
      <Flor className="profile-hero-watermark" />
      <div className="profile-hero-copy"><div className="profile-hero-pills"><span className={available ? 'available' : 'unavailable'}>{available ? 'A aceitar pedidos' : creator.availabilityStatus === 'PAUSED' ? 'Em pausa' : 'Sem vagas'}</span>{(creator.category || creator.location) && <span>{[creator.category, creator.location].filter(Boolean).join(' · ')}</span>}</div><h1>{creator.displayName}</h1><p>nadm.ao/{creator.handle}</p></div>
      <div className="profile-hero-actions">{own ? <><LinkAction href="/estudio/perfil" secondary>Editar perfil</LinkAction><LinkAction href="/estudio/caixa"><Icon name="inbox" className="size-[19px]" />Ver a caixa</LinkAction></> : <><Link href={`/${creator.handle}/membro`} className="profile-membership"><span>Ser membro</span><small>{memberOffer ? `${formatMoney(memberOffer.price)}/mês` : 'Ver adesão'}</small></Link><LinkAction href={`/${creator.handle}/dm`}><Icon name="chat" className="size-[19px]" />Abrir DM</LinkAction></>}</div>
    </section>
    <div className="profile-desktop-layout">
      <aside className="profile-desktop-side">
        <section className="profile-desktop-identity"><div className="flex items-center gap-3.5"><Avatar name={creator.displayName} url={creator.avatarUrl} large /><div className="min-w-0"><strong>{creator.displayName}</strong><small>{creator.responseTimeHours ? `Responde em ~${creator.responseTimeHours}h` : `@${creator.handle}`}</small></div></div>{creator.bio && <p>{creator.bio}</p>}<div className="profile-desktop-facts"><NumberFact value={String(items.length)} label="publicações" /><NumberFact value={total === null ? '—' : compactFollowers(total.toString())} label="seguidores" /><NumberFact value={creator.responseTimeHours ? `${creator.responseTimeHours}h` : '—'} label="resposta" /></div>{!own && <button className="follow-toggle" aria-pressed={followed} onClick={onFollow}>{followed ? 'A seguir ✓' : '+ Seguir'}</button>}</section>
        <section className="profile-desktop-trust"><span className="profile-trust-flower"><Flor className="size-[42px]" /><Icon name={creator.verified ? 'check' : 'shield'} className="size-[18px]" /></span><div><strong>{creator.verified ? 'Verificado pela NaDM' : 'Pagamento protegido'}</strong><small>{creator.verified ? 'Identidade confirmada' : 'Conversa, pedido e entrega juntos.'}</small></div><span className="profile-desktop-score"><b className="algarismos">{rating}</b><small>{reviews.length} avaliações</small></span><div className="profile-desktop-trust-facts"><NumberFact value={String(creator.completedDeals ?? '—')} label="entregues" /><NumberFact value={String(offers.length)} label="ofertas" /><NumberFact value={creator.responseTimeHours ? `${creator.responseTimeHours}h` : '—'} label="em média" /></div></section>
        <section className="profile-desktop-contracts"><div className="profile-section-caption"><Rotulo>Contratar</Rotulo><span>{offers.length} ofertas</span></div><div className="profile-offer-list">{offers.map(offer => <OfferRow key={offer.id} offer={offer} handle={creator.handle} available={available} own={own} />)}</div><p className="profile-desktop-fee">Os preços já incluem os 5% da NaDM. {own ? 'Recebes o valor de tabela menos os 5% do teu lado.' : `${creator.displayName.split(' ')[0]} recebe o valor de tabela menos os 5% do lado dela.`}</p>{own ? <LinkAction href="/estudio/ofertas" secondary className="mt-3 w-full">Gerir ofertas</LinkAction> : <LinkAction href={`/${creator.handle}/dm`} secondary className="mt-3 w-full">Ver tudo na DM</LinkAction>}</section>
        {!own && <Link href={`/${creator.handle}/mimar`} className="profile-desktop-mimo"><span><Flor /></span><span className="min-w-0"><b>Mimar {creator.displayName.split(' ')[0]}</b><small>Sem entrega e sem prazo, desde {formatMoney(estimativaDaCompra({ amount: MIMO_CHIPS[0], currency: 'AOA' }).total)}</small></span></Link>}
        <section className="profile-desktop-reach"><Rotulo>Alcance · redes sociais</Rotulo><p className="algarismos">{total === null ? '—' : formatFollowers(total)} <small>seguidores</small></p><ReachSummary accounts={socialAccounts} /><SocialReachDetails accounts={socialAccounts} own={own} error={socialError} /></section>
      </aside>
      <div className="profile-desktop-main">
        {contentProblem ?? <>{playlists.length > 0 && <section><DesktopHeading title="Playlists" note={`${playlists.length} disponíveis`} /><div className="profile-desktop-playlists">{playlists.map((item, index) => <PlaylistCard key={item.id} item={item} handle={creator.handle} index={index} />)}</div></section>}<section><DesktopHeading title="Publicações" note={`${publications.length} · ${publications.filter(item => item.visibility === 'PUBLIC').length} livres`} />{publications.length ? <div className="profile-content-grid">{publications.map((item, index) => <ProfileTile key={item.id} item={item} handle={creator.handle} index={index} />)}</div> : <Vazio titulo="Ainda sem publicações" texto="As próximas publicações deste criador aparecem aqui." accao={own ? <LinkAction href="/estudio/publicar">Primeira publicação</LinkAction> : undefined} />}</section></>}
        <section id="profile-reviews"><DesktopHeading title="O que dizem" note={reviews.length ? `${rating} · ${reviews.length} avaliações` : 'Reputação em construção'} />{reviewProblem ?? <ReviewList reviews={reviews} rating={rating} completedDeals={creator.completedDeals} desktop />}</section>
        {!own && <CreateProfileLink href="/criar-perfil" />}
      </div>
    </div>
    <footer className="profile-desktop-footer"><span><Flor className="size-[22px]" /><b>NaDM</b><small>A tua DM passa a loja</small></span><span><Link href="/descobrir">Descobrir</Link><Link href="/seguranca">Segurança</Link><Link href="/definicoes">Definições</Link><small>Luanda · Kz</small></span></footer>
  </div>;
}

function NumberFact({ value, label }: { value: string; label: string }) {
  return <div><div className="algarismos text-[19px] font-[1000]">{value}</div><div className="text-[11px] font-[700] text-dim">{label}</div></div>;
}
function DesktopHeading({ title, note }: { title: string; note?: string }) {
  return <div className="profile-desktop-heading"><h2>{title}</h2><i />{note && <span>{note}</span>}</div>;
}
function OfferRow({ offer, handle, available, own }: { offer: ViewerProfile['offers'][number]; handle: string; available: boolean; own: boolean }) {
  const content = <><span className="min-w-0 flex-1"><b>{offer.title}</b><small>{offer.slaHours < 24 ? `${offer.slaHours} h` : `${Math.ceil(offer.slaHours / 24)} dias`} · {offer.kind === 'BOOKING' ? 'horário marcado' : 'prazo de entrega'}</small></span><span className="profile-offer-price"><b className="algarismos">{formatMoney(offer.price)}</b><small>{own ? 'A tua oferta' : available ? offer.kind === 'BOOKING' ? 'Escolher horário' : 'Fazer pedido' : 'Indisponível'}</small></span></>;
  return available && !own ? <Link className="profile-offer-row" href={profileOfferHref(handle, offer)}>{content}</Link> : <div className="profile-offer-row">{content}</div>;
}
function PlaylistCard({ item, handle, index = 0 }: { item: ContentItem; handle: string; index?: number }) {
  const locked = item.access === 'LOCKED';
  return <Link href={`/${handle}/playlist/${item.id}`} className="profile-playlist v4-hover" style={{ '--item-index': index } as CSSProperties}><span className="profile-playlist-cover">{item.coverUrl ? <img src={item.coverUrl} alt="" /> : <Flor className="size-12 opacity-30" />}{item.access === 'GRANTED' && item.media.length > 0 && <span className="profile-playlist-count">{item.media.length} {item.media.length === 1 ? 'vídeo' : 'vídeos'}</span>}{item.visibility === 'MEMBERS' && <span className="profile-playlist-access">Membros</span>}<span className={`profile-playlist-play ${locked ? 'locked' : ''}`}><Icon name={locked ? 'lock' : 'video'} className="size-[18px]" /></span></span><span className="profile-playlist-caption"><b>{item.title || item.caption || 'Playlist'}</b><span><small>{locked ? 'Prévia e acesso' : 'Abrir playlist'}</small><strong className="algarismos">{item.price ? formatMoney(item.price) : item.visibility === 'MEMBERS' ? 'Membros' : 'Livre'}</strong></span></span></Link>;
}
function ReviewList({ reviews, rating, completedDeals, desktop = false }: { reviews: PublicReview[]; rating: string; completedDeals?: number; desktop?: boolean }) {
  if (!reviews.length) return <Vazio titulo="A confiança constrói-se" texto="As primeiras avaliações aparecem aqui depois de um trabalho concluído." />;
  return <div className={desktop ? 'profile-review-grid' : 'profile-review-list'}>{!desktop && <div className="profile-review-summary"><b className="algarismos">{rating}</b><span><strong>{completedDeals === undefined ? `${reviews.length} avaliações verificadas` : `${completedDeals} trabalhos concluídos`}</strong><small>Avaliações de pedidos concluídos</small></span></div>}{reviews.map(review => <article key={review.id} className="profile-review"><div className="flex items-center justify-between gap-3"><span className="flex gap-1" aria-label={review.rating + ' de 5 flores'}>{Array.from({ length: 5 }, (_, index) => <Flor key={index} className={`size-[17px] ${index < review.rating ? '' : 'opacity-20'}`} />)}</span><time dateTime={review.publishedAt}>{new Date(review.publishedAt).toLocaleDateString('pt-AO')}</time></div>{review.body && <p>{review.body}</p>}<small>Pedido concluído · avaliação verificada</small></article>)}</div>;
}
function CreateProfileLink({ href }: { href: string }) {
  return <Link href={href} className="profile-create-link v4-hover"><Flor className="profile-create-watermark" /><span className="profile-create-icon"><Flor /></span><span className="min-w-0 flex-1"><b>Criar o meu NaDM</b><small>O teu link, as tuas ofertas, o teu preço.</small></span><Icon name="arrow" className="size-4 shrink-0 text-lime-text" /></Link>;
}
function ProfileTile({ item, handle, featured = false, index = 0 }: { item: ContentItem; handle: string; featured?: boolean; index?: number }) {
  const locked = item.access === 'LOCKED';
  const kind = item.kind === 'VIDEO' ? 'Vídeo' : item.kind === 'ALBUM' ? 'Álbum' : 'Foto';
  return <article className={`profile-tile ${featured ? 'featured' : ''}`} style={{ '--item-index': Math.min(index, 8) } as CSSProperties}><Link href={`/${handle}/p/${item.id}`} aria-label={`Abrir ${item.title || item.caption || kind}`}>
    {item.coverUrl ? <img src={item.coverUrl} alt="" className={locked ? 'locked' : ''} /> : <Flor className="size-12 opacity-25" />}
    {featured && <span className="tile-recent">Mais recente</span>}<span className="tile-kind">{kind}</span>
    {!locked && item.kind === 'VIDEO' && <span className="profile-tile-play"><Icon name="video" className="size-4" /></span>}
    {locked && <span className="tile-lock"><Flor className="size-[132px] opacity-[.16]" /><b><Icon name="lock" className="size-3" />{item.price ? formatMoney(item.price) : 'Membros'}</b></span>}
  </Link><ContentLike contentId={item.id} compact /></article>;
}
