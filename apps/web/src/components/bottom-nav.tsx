'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useSession } from '@/lib/session';
import { useNavBadges } from '@/lib/nav-badges';
import { Icon, type IconName } from './icon';
import { Avatar } from './viewer-ui';

/**
 * A barra inferior do telemóvel e a barra lateral de secretária são a mesma
 * árvore: abaixo de 1024px é a cápsula de quatro entradas dos ecrãs P12/P25, e
 * acima é a coluna fixa de W2 (criador) e W3 (marca), com o segundo grupo e o
 * cartão de conta que só existem onde há espaço para eles.
 */
interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  /** Entradas que só cabem na coluna de secretária. */
  desktopOnly?: boolean;
  /** Primeira entrada de um segundo grupo; o rótulo abre o grupo. */
  group?: string;
}

const viewer: NavItem[] = [
  { href: '/inicio', label: 'Início', icon: 'home' },
  { href: '/descobrir', label: 'Descobrir', icon: 'search' },
  { href: '/conversas', label: 'DM', icon: 'chat' },
  { href: '/meu', label: 'Meu', icon: 'bookmark' },
];
export function BottomNav() {
  const pathname = usePathname();
  const { profile, mode, setMode } = useSession();
  const badges = useNavBadges();
  const brand = pathname.startsWith('/marca') || (mode === 'brand' && ['/notificacoes', '/seguranca', '/definicoes'].includes(pathname));
  const creator = pathname.startsWith('/estudio') || pathname === '/wallet' || (mode === 'creator' && !!profile && (pathname === `/${profile.handle}` || pathname === `/${profile.handle}/partilhar`)) || (['/notificacoes', '/seguranca', '/definicoes'].includes(pathname) && mode === 'creator');
  const show = brand || creator || (profile && pathname === '/' + profile.handle) || ['/inicio', '/descobrir', '/conversas', '/meu', '/deals', '/notificacoes', '/seguranca', '/definicoes'].includes(pathname) || pathname.endsWith('/partilhar');
  if (!show || pathname.startsWith('/estudio/pedidos/')) return null;
  const items: NavItem[] = brand ? [
    { href: '/marca', label: 'Painel', icon: 'home' },
    { href: '/marca/campanhas', label: 'Campanhas', icon: 'briefcase' },
    { href: '/marca/criadores', label: 'Criadores', icon: 'search' },
    { href: '/marca/caixa', label: 'Caixa', icon: 'inbox' },
    { href: '/definicoes', label: 'Definições', icon: 'settings', desktopOnly: true, group: 'Empresa' },
  ] : creator ? [
    { href: '/estudio', label: 'Painel', icon: 'home' },
    { href: '/estudio/caixa', label: 'Caixa', icon: 'inbox' },
    { href: '/estudio/publicar', label: 'Criar', icon: 'plus' },
    { href: profile ? `/${profile.handle}` : '/estudio/perfil', label: 'Perfil', icon: 'user' },
    { href: '/estudio/ofertas', label: 'Ofertas', icon: 'tag', desktopOnly: true, group: 'Gerir' },
    { href: '/estudio/agenda', label: 'Agenda', icon: 'calendar', desktopOnly: true },
    { href: '/wallet', label: 'Carteira', icon: 'wallet', desktopOnly: true },
    { href: '/estudio/numeros', label: 'Números', icon: 'chart', desktopOnly: true },
    { href: '/estudio/eventos', label: 'Eventos', icon: 'calendar', desktopOnly: true },
    { href: '/estudio/pro', label: 'NaDM Pro', icon: 'sparkle', desktopOnly: true },
  ] : viewer;
  const role = brand ? 'brand' : creator ? 'creator' : 'buyer';
  return <nav aria-label={brand ? 'Navegação da marca' : creator ? 'Navegação do criador' : 'Navegação do espectador'} className="app-nav grid flex-none grid-cols-4 gap-0.5 border-t border-line bg-bg px-2 pt-[7px] pb-[max(8px,env(safe-area-inset-bottom))]">
    <div className="nav-brand" aria-hidden="true"><span>NaDM</span><small>{brand ? 'A tua marca' : creator ? 'O teu estúdio' : 'O teu espaço'}</small></div>
    {items.map(item => {
      const active = pathname === item.href || (brand && item.href !== '/marca' && pathname.startsWith(item.href + '/')) || (item.href === '/meu' && pathname === '/deals') || (creator && item.label === 'Perfil' && pathname === '/estudio/perfil');
      const count = badges[item.href];
      return <NavEntry key={item.href} group={item.group}>
        <Link href={item.href} onClick={() => setMode(role)} aria-current={active ? 'page' : undefined} className={`${item.desktopOnly ? 'nav-desktop-only ' : ''}flex min-h-[52px] flex-col items-center gap-[3px] rounded-2xl pb-[7px] text-[10px] tracking-[.01em] ${active ? 'font-[900] text-ink' : 'font-extrabold text-dim'}`}>
          <span className={`flex h-[31px] w-[46px] items-center justify-center rounded-full ${active ? 'bg-lime text-lime-ink' : ''}`}><Icon name={item.icon} className="size-5" strokeWidth="2.6" /></span>{item.label}
          {count ? <span className="nav-badge algarismos" aria-label={`${count} por responder`}>{count}</span> : null}
        </Link>
      </NavEntry>;
    })}
    {(brand || creator) && profile ? <div className="nav-account nav-desktop-only">
      <Avatar name={profile.displayName} url={profile.avatarUrl} />
      <span className="min-w-0 flex-1">
        <b>{profile.displayName}</b>
        <small><i className={profile.availabilityStatus === 'AVAILABLE' ? 'is-available' : 'is-paused'} />{profile.availabilityStatus === 'AVAILABLE' ? 'Disponível' : profile.availabilityStatus === 'PAUSED' ? 'Em pausa' : 'Sem vagas'}</small>
      </span>
      <Link href="/definicoes" aria-label="Definições" className="nav-account-settings"><Icon name="settings" className="size-[17px]" /></Link>
    </div> : null}
  </nav>;
}

/**
 * O rótulo do segundo grupo da coluna, antes da entrada que o abre. Fica num
 * componente porque a linha tem de existir no fluxo da grelha do telemóvel sem
 * aparecer lá — e `display:contents` mantém a grelha a contar as entradas.
 */
function NavEntry({ group, children }: { group?: string; children: ReactNode }) {
  if (!group) return <>{children}</>;
  return <><span className="nav-group" aria-hidden="true">{group}</span>{children}</>;
}
