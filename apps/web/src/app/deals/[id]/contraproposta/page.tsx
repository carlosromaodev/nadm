'use client';
import { useParams } from 'next/navigation';
import { CounterOfferPanel } from '@/components/counter-offer';
import { Screen, TituloComVolta } from '@/components/screen';
import { ACarregar } from '@/components/states';
import { LoadError } from '@/components/viewer-ui';
import type { DealDetail } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useResource } from '@/lib/viewer-data';
export default function CounterOfferPage() {
  const { id } = useParams<{ id: string }>();
  const { userId } = useSession();
  const resource = useResource<DealDetail>(userId ? `/deals/${id}` : null, userId);
  return <Screen header={<TituloComVolta voltarPara={`/deals/${id}`} titulo="Ajustar o acordo" subtitulo={resource.data?.reference} />}>{resource.error ? <LoadError message={resource.error} retry={resource.retry} /> : resource.data ? <CounterOfferPanel deal={resource.data} reload={resource.retry} /> : <ACarregar />}</Screen>;
}
