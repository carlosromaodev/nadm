'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Flor } from './flor';
import { Icon } from './icon';

const LINKS = [
  { href: '/inicio', label: 'Início' },
  { href: '/descobrir', label: 'Descobrir' },
  { href: '/conversas', label: 'DM' },
  { href: '/meu', label: 'Meu' },
] as const;

/** Barra superior das novas superfícies W7/W8 do catálogo desktop v7. */
export function DesktopViewerHeader({ activeDeals = 0 }: { activeDeals?: number }) {
  const pathname = usePathname();

  return (
    <header className="v7-viewer-header v7-desktop-only">
      <Link href="/inicio" className="v7-viewer-brand" aria-label="NaDM início">
        <Flor />
        <span>NaDM</span>
      </Link>
      <nav aria-label="Navegação principal">
        {LINKS.map((item) => {
          const active = pathname === item.href
            || (item.href === '/conversas' && (pathname.startsWith('/conversas/') || pathname.startsWith('/deals/')))
            || (item.href === '/meu' && pathname === '/deals');
          return <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined}>{item.label}</Link>;
        })}
      </nav>
      <Link href="/descobrir" className="v7-viewer-search">
        <Icon name="search" />
        <span>Procurar criadores, playlists, eventos</span>
      </Link>
      <span className="v7-viewer-spacer" />
      {activeDeals > 0 ? <Link href="/deals" className="v7-viewer-deals"><i />{activeDeals} {activeDeals === 1 ? 'pedido a caminho' : 'pedidos a caminho'}</Link> : null}
      <Link href="/meu" className="v7-viewer-account" aria-label="Abrir o meu espaço"><Icon name="user" /></Link>
    </header>
  );
}
