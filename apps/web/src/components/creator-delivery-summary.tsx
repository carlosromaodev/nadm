'use client';
import { Flor } from './flor';
import { deadlineProgress } from './creator-queue';
import type { Deal, DealDetail } from '@/lib/api';
import { estadoVisual } from '@/lib/deal-state';
import { formatMoney } from '@/lib/money';

export function deliveryStage(deal: Deal): number {
  if (deal.escrowStatus === 'REFUNDED' || ['DECLINED', 'EXPIRED', 'REFUNDED'].includes(deal.status)) return -1;
  if (deal.approvedAt || deal.escrowStatus === 'RELEASED') return 4;
  if (deal.status === 'DELIVERED') return 3;
  if (deal.status === 'IN_PROGRESS') return 2;
  if (deal.status === 'ACCEPTED') return 1;
  return deal.escrowStatus === 'HELD' ? 0 : -1;
}
export function DeliveryTimeline({ deal }: { deal: Deal }) {
  const stage = deliveryStage(deal);
  return <ol aria-label="Progresso da entrega" className="flex items-center px-1 pt-2 pb-4">{['Pago', 'Aceite', 'Em curso', 'Entregue', 'Aprovado'].map((label, index) => {
    const done = stage >= index, next = stage >= 0 && index === stage + 1;
    return <li key={label} className={`flex min-w-0 items-center ${index ? 'flex-1' : ''}`}>
      {index > 0 && <span aria-hidden className={`mb-[17px] h-0.5 min-w-1 flex-1 rounded-full ${done ? 'bg-lime' : 'bg-surface2'}`} />}
      <span aria-current={next ? 'step' : undefined} className="flex w-[45px] shrink-0 flex-col items-center gap-1"><Flor className={`${next ? 'anima-flor' : done ? 'anima-flor-abre' : ''} ${next ? 'size-[22px]' : 'size-[18px]'}`} fill={done ? 'var(--color-lime)' : next ? 'var(--color-lime-text)' : 'var(--color-surface2)'} /><span className={`whitespace-nowrap text-[9px] ${done || next ? 'font-[900]' : 'font-bold text-dim'}`}>{label}</span></span>
    </li>;
  })}</ol>;
}
export function DeliveryTicket({ deal, now }: { deal: Deal & { dispute?: DealDetail['dispute'] }; now: Date }) {
  const state = estadoVisual(deal.status, deal.escrowStatus);
  const failed = state.tom === 'mau' || deal.escrowStatus === 'FAILED';
  const funds = deal.escrowStatus === 'REFUNDED' ? 'devolvido ao cliente' : deal.status === 'DELIVERED' ? 'retido até o cliente aprovar' : state.retido;
  const pendingApproval = deal.status === 'DELIVERED' || deal.escrowStatus === 'RELEASED';
  const elapsed = failed || pendingApproval ? null : deadlineProgress(deal, now);
  const deadline = deal.status === 'PROPOSED' ? deal.expiresAt : deal.dueAt;
  const remaining = deadline ? Date.parse(deadline) - now.getTime() : null;
  const overdue = !pendingApproval && remaining !== null && remaining <= 0;
  const tone = state.tom === 'mau' || overdue ? 'border border-danger bg-[color-mix(in_oklch,var(--color-danger)_13%,var(--color-surface))] text-ink' : deal.escrowStatus === 'HELD' && !deal.dispute ? 'bg-lime text-lime-ink' : 'border border-amber bg-[color-mix(in_oklch,var(--color-amber)_14%,var(--color-surface))] text-ink';
  const time = failed ? state.tom === 'mau' ? 'Fechado' : 'Por pagar' : pendingApproval ? deal.escrowStatus === 'RELEASED' ? 'Aprovado' : 'Em revisão' : remaining === null ? 'Sem prazo' : remaining <= 0 ? 'Expirou' : remaining >= 86_400_000 ? `${Math.floor(remaining / 86_400_000)}d ${Math.floor(remaining / 3_600_000) % 24}h` : `${Math.floor(remaining / 3_600_000)}h ${Math.floor(remaining / 60_000) % 60}m`;
  return <section aria-label="Prazo e pagamento" className={`anima-sobe relative mt-3.5 overflow-hidden rounded-[26px] ${tone}`}>
    <Flor className="anima-flor pointer-events-none absolute -top-[34px] -right-[30px] size-[130px] opacity-[.14]" fill="currentColor" style={{ animationDuration: '30s' }} />
    <div className="relative flex items-center gap-3.5 px-4 pt-4 pb-3.5">
      <span className="relative size-[74px] shrink-0"><svg viewBox="0 0 100 100" aria-hidden className="size-full -rotate-90"><circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" strokeOpacity=".16" strokeWidth="8" /><circle className="anima-barra" cx="50" cy="50" r="42" fill="none" stroke="currentColor" strokeWidth="8" strokeLinecap="round" strokeDasharray={`${elapsed === null ? 0 : (100 - elapsed) / 100 * 264} 264`} /></svg><span role="status" className="algarismos absolute inset-0 flex items-center justify-center p-2 text-center text-[13px] leading-[1.05] font-[1000] tracking-[-.03em]">{time}</span></span>
      <div className="min-w-0 flex-1"><p className="text-[9.5px] font-extrabold uppercase tracking-[.14em] opacity-75">{failed || pendingApproval ? state.etiqueta : deal.status === 'PROPOSED' ? 'Responde até' : 'Entrega até'}</p>{!failed && <p className="algarismos mt-1.5 text-[27px] leading-none font-[1000] tracking-[-.045em]">{formatMoney(deal.creatorNet)}</p>}<p className="mt-1 text-[10.5px] font-extrabold opacity-80">{failed ? 'Não recebes este valor' : 'Recebes'} · {funds}</p></div>
    </div>
    <div aria-hidden className="relative border-t-2 border-dashed border-current/25"><span className="absolute -top-3 -left-[11px] size-[22px] rounded-full bg-bg" /><span className="absolute -top-3 -right-[11px] size-[22px] rounded-full bg-bg" /></div>
    <dl className="relative grid grid-cols-2 gap-x-3 gap-y-2.5 px-4 pt-[13px] pb-[15px]">{[
      ['Prazo prometido', `${deal.offer.slaHours} horas`], ['Valor do pedido', formatMoney(deal.price)],
      ['Alterações', `${deal.revisionsRemaining} ${deal.revisionsRemaining === 1 ? 'disponível' : 'disponíveis'}`], ['Taxa NaDM', formatMoney(deal.creatorFee)],
    ].map(([label, value]) => <div key={label}><dt className="text-[9px] font-extrabold uppercase tracking-[.12em] opacity-70">{label}</dt><dd className="algarismos mt-0.5 text-[13px] font-[1000] tracking-[-.02em]">{value}</dd></div>)}</dl>
  </section>;
}
