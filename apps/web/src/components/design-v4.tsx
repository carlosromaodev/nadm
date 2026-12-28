'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Flor } from './flor';
import { Icon } from './icon';
import { Avatar } from './viewer-ui';
import { useTheme } from './theme-provider';
import type { Deal } from '@/lib/api';
import { estadoVisual } from '@/lib/deal-state';

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  return <button className="icon-button" aria-label={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}><Icon name={theme === 'dark' ? 'sun' : 'moon'} className="size-[18px]" /></button>;
}

export function HeaderActions({ search = false }: { search?: boolean }) {
  return <div className="flex items-center gap-1.5"><ThemeToggle /><Link href="/definicoes" aria-label="Definições" className="icon-button"><Icon name="settings" className="size-[18px]" /></Link>{search && <Link href="/descobrir" aria-label="Procurar criadores" className="icon-button"><Icon name="search" className="size-[18px]" /></Link>}<Link href="/notificacoes" aria-label="Notificações" className="icon-button"><Icon name="bell" className="size-[18px]" /></Link></div>;
}

export function SectionHeading({ children, href, action = 'Ver todos' }: { children: ReactNode; href?: string; action?: string }) {
  return <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-[16px] font-[1000] tracking-[-.025em]">{children}</h2>{href && <Link href={href} className="text-[11px] font-[900] text-lime-text">{action} <span aria-hidden>↗</span></Link>}</div>;
}

export function ProgressAvatar({ name, url, waiting = false }: { name: string; url?: string | null; waiting?: boolean }) {
  return <span className={`v4-avatar-ring ${waiting ? 'waiting' : ''}`}><Avatar name={name} url={url} /></span>;
}

export function DealJourney({ deal }: { deal: Deal }) {
  const step = deal.escrowStatus === 'RELEASED' ? 3 : deal.status === 'DELIVERED' ? 2 : ['ACCEPTED', 'IN_PROGRESS'].includes(deal.status) ? 1 : 0;
  const days = deal.dueAt ? Math.ceil((Date.parse(deal.dueAt) - Date.now()) / 86400000) : null;
  return <Link href={`/deals/${deal.id}`} className="v4-journey block">
    <Flor className="pointer-events-none absolute -right-[30px] -bottom-10 size-[150px] opacity-[.14]" fill="currentColor" />
    <div className="relative flex items-center gap-2.5"><span className="flex size-10 shrink-0 items-center justify-center rounded-full border-2 border-lime-ink bg-black/10"><Icon name="inbox" className="size-5" /></span><div className="min-w-0 flex-1"><p className="text-[9.5px] font-extrabold uppercase tracking-[.14em] opacity-70">A caminho de ti</p><h3 className="mt-0.5 line-clamp-2 text-[16px] leading-[1.2] font-[1000] tracking-[-.02em]">{deal.offer.title}</h3></div><span className="shrink-0 text-right"><b className="algarismos block text-[18px] leading-none font-[1000]">{days === null ? 'Na DM' : days < 0 ? 'Atrasado' : days === 0 ? 'Hoje' : `${days} ${days === 1 ? 'dia' : 'dias'}`}</b><span className="mt-[3px] block text-[9.5px] font-extrabold opacity-70">{days === null ? deal.reference : 'prazo de entrega'}</span></span></div>
    <p className="relative mt-3 text-[11px] font-extrabold opacity-75">{estadoVisual(deal.status, deal.escrowStatus).etiqueta}{deal.dueAt ? ` · ${new Date(deal.dueAt).toLocaleString('pt-AO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}</p>
    <ol className="v4-steps" aria-label="Progresso do pedido">{['Pedido', 'Em curso', 'Entrega', 'Aprovado'].map((label, index) => <li key={label} className={index <= step ? 'done' : ''} aria-current={index === step ? 'step' : undefined}><Flor className="size-[23px]" fill="currentColor" /><span>{label}</span></li>)}</ol>
  </Link>;
}
