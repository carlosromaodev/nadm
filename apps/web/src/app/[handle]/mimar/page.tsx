'use client';
import { useParams, useRouter } from 'next/navigation';
import { Screen, TituloComVolta } from '@/components/screen';
import { ACarregar } from '@/components/states';
import { MimoSheet } from '@/components/mimo-sheet';
import { LoadError } from '@/components/viewer-ui';
import { useResource, type ViewerProfile } from '@/lib/viewer-data';

/**
 * Mimar por ligação directa.
 *
 * No design 6 mimar é uma folha por cima do que se estava a ver, e não um ecrã
 * — quem chega por aqui (da DM, de uma ligação partilhada) recebe a mesma
 * folha, sobre o perfil, e volta ao perfil quando a fecha.
 */
export default function MimoPage() {
  const { handle } = useParams<{ handle: string }>();
  const router = useRouter();
  const profile = useResource<ViewerProfile>(`/profiles/${encodeURIComponent(handle)}`);
  if (profile.error) return <Screen header={<TituloComVolta voltarPara={'/' + handle} titulo="Mimar" />}><LoadError message={profile.error} retry={profile.retry} /></Screen>;
  if (!profile.data) return <ACarregar />;
  return <Screen header={<TituloComVolta voltarPara={'/' + handle} titulo={'Mimar ' + profile.data.displayName} subtitulo="Apoio livre · sem entrega" />}>
    <p className="text-[13px] font-bold leading-relaxed text-dim">Um mimo é dinheiro sem encomenda: sem prazo, sem entrega e sem alterações. Escolhe o valor na folha.</p>
    <MimoSheet name={profile.data.displayName} onClose={() => router.push(`/${handle}`)} />
  </Screen>;
}
