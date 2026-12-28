'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Screen, TituloComVolta } from '@/components/screen';
import { DealJourney, SectionHeading } from '@/components/design-v4';
import { ACarregar } from '@/components/states';
import { LinkAction, LoadError } from '@/components/viewer-ui';
import { Vazio } from '@/components/ui';
import { useSession } from '@/lib/session';
import { useResource } from '@/lib/viewer-data';
import type { DealDetail } from '@/lib/api';
import { formatMoney } from '@/lib/money';
export default function CampaignPage() {
  const { id } = useParams<{ id: string }>();
  const { userId } = useSession();
  const resource = useResource<DealDetail>(userId ? `/deals/${id}` : null, userId);
  const deal = resource.data;
  return <Screen brand header={<TituloComVolta voltarPara="/marca/campanhas" titulo="Colaboração" subtitulo={deal?.reference} />} footer={deal && <LinkAction href={`/deals/${id}`} className="w-full">Abrir conversa e ações</LinkAction>}>
    {resource.error ? <LoadError message={resource.error} retry={resource.retry} /> : !deal ? <ACarregar /> : deal.viewerRole !== 'buyer' ? <Vazio titulo="Esta colaboração pertence ao cliente" texto="Acompanha este pedido pela tua caixa de criador." /> : <div className="v4-rise mx-auto max-w-4xl space-y-4"><DealJourney deal={deal} /><div className="grid grid-cols-2 gap-3"><div className="v4-card"><p className="rotulo">{deal.escrowStatus === 'RELEASED' ? 'Libertado' : deal.escrowStatus === 'REFUNDED' ? 'Devolvido' : deal.escrowStatus === 'HELD' ? 'Retido' : 'Por pagar'}</p><p className="mt-2 text-xl font-[1000]">{formatMoney(deal.amount)}</p></div><div className="v4-card"><p className="rotulo">Revisões restantes</p><p className="mt-2 text-xl font-[1000]">{deal.revisionsRemaining}</p></div></div>{deal.status === 'COUNTER_OFFERED' && <Link href={`/deals/${id}/contraproposta`} className="v4-card block !border-lime"><b>Uma contraproposta precisa de ti ↗</b><p className="mt-1 text-xs text-dim">Compara as condições e confirma apenas a diferença, se existir.</p></Link>}<section className="v4-card"><SectionHeading>Briefing</SectionHeading><p className="whitespace-pre-wrap text-sm leading-relaxed text-dim">{deal.brief || 'Não foi pedido briefing para esta oferta.'}</p></section><section><SectionHeading>Entregas · {deal.deliveries.length}</SectionHeading>{deal.deliveries.length ? deal.deliveries.map(delivery => <Link key={delivery.id} href={`/deals/${id}/entrega`} className="v4-card mb-2 block"><b className="text-sm">Versão {delivery.version}</b><p className="mt-2 line-clamp-3 text-xs leading-relaxed text-dim">{delivery.note}</p><span className="mt-3 block text-xs font-[900] text-lime-text">{delivery.acceptedAt ? 'Aprovada' : delivery.rejectedAt ? 'Alterações pedidas' : 'Rever entrega'} ↗</span></Link>) : <p className="v4-notice">A entrega aparece aqui quando o criador a enviar. A aprovação aplica-se ao pedido completo, não a peças individuais.</p>}</section></div>}
  </Screen>;
}
