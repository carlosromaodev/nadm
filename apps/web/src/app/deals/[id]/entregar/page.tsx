'use client';

import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ConfirmSheet } from '@/components/confirm-sheet';
import { DeliveryTicket, DeliveryTimeline } from '@/components/creator-delivery-summary';
import { ProgressAvatar } from '@/components/design-v4';
import { Icon } from '@/components/icon';
import { Screen, TituloComVolta } from '@/components/screen';
import { LoadError } from '@/components/viewer-ui';
import { ACarregar, AvisoSemSessao } from '@/components/states';
import { Botao, Pastilha, Rotulo } from '@/components/ui';
import { api, ApiError, type DealDetail } from '@/lib/api';
import { estadoVisual } from '@/lib/deal-state';
import { useSession } from '@/lib/session';

/**
 * P23 — o criador decide e entrega.
 *
 * O contraponto do P9: o mesmo pedido visto por quem tem de o fazer. Prazo e
 * pagamento no mesmo cartão, o briefing verbatim — é contra ele que se grava —
 * e recusar sem castigo, porque é o que evita entregas más feitas a correr.
 */
export default function EntregarPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { userId, ready } = useSession();

  const [deal, setDeal] = useState<DealDetail | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aTrabalhar, setATrabalhar] = useState(false);
  const [nota, setNota] = useState('');
  const [aRecusar, setARecusar] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(timer); }, []);

  const carregar = useCallback(async () => {
    if (!userId) return;
    try {
      setDeal(await api<DealDetail>(`/deals/${id}`, { actorUserId: userId }));
    } catch {
      setErro('Não foi possível carregar o pedido.');
    }
  }, [id, userId]);

  useEffect(() => {
    if (ready) void carregar();
  }, [ready, carregar]);

  if (!ready) return null;
  if (!userId) return <AvisoSemSessao />;
  if (!deal) return erro ? <Screen header={<TituloComVolta voltarPara={`/deals/${id}`} titulo="Pedido" />}><LoadError message={erro} retry={carregar} /></Screen> : <ACarregar />;
  if (deal.viewerRole !== 'creator') return <Screen header={<TituloComVolta voltarPara={`/deals/${id}`} titulo="Pedido do cliente" />}><p className="v4-notice">Só o criador pode aceitar e enviar esta entrega. Acompanha o teu pedido na conversa.</p></Screen>;

  const estado = estadoVisual(deal.status, deal.escrowStatus);
  const podeDecidir = deal.status === 'PROPOSED' && deal.escrowStatus === 'HELD';
  const podeEntregar = ['ACCEPTED', 'IN_PROGRESS'].includes(deal.status) && !deal.dispute;

  async function agir(accao: () => Promise<unknown>, destino?: string) {
    setATrabalhar(true);
    try {
      await accao();
      if (destino) router.push(destino);
      else await carregar();
      setErro(null);
    } catch (error) {
      setErro(error instanceof ApiError ? error.message : 'A acção falhou.');
    } finally {
      setATrabalhar(false);
    }
  }

  return (
    <Screen
      contentClassName="delivery-content"
      header={
        <div className="flex items-center gap-[11px]">
          <button aria-label="Voltar à caixa" onClick={() => router.push('/estudio/caixa')} className="icon-button shrink-0"><Icon name="back" className="size-4" /></button>
          <span className="shrink-0 [&_.v4-avatar-ring]:!size-11"><ProgressAvatar name={deal.counterparty?.displayName ?? 'Cliente'} waiting={estado.tom !== 'ok'} /></span>
          <div className="min-w-0">
            <h1 className="truncate text-[15px] font-[1000] tracking-[-.02em]">
              {deal.counterparty?.displayName ?? 'Cliente'}
            </h1>
            <div className="algarismos truncate text-[11.5px] font-[700] text-dim">
              pediu {deal.offer.title} · {deal.reference}
            </div>
          </div>
          <Pastilha tom={estado.tom}>{estado.etiqueta}</Pastilha>
        </div>
      }
      footer={
        <>
          {erro ? (
            <p className="mb-2.5 text-[12px] font-[800] text-danger" role="alert">
              {erro}
            </p>
          ) : null}

          {podeDecidir ? (
            <>
              <Botao
                bloco
                className="shadow-[0_8px_22px_color-mix(in_oklch,var(--color-lime)_22%,transparent)]"
                onClick={() =>
                  void agir(() =>
                    api(`/deals/${deal.id}/accept`, { method: 'POST', actorUserId: userId }),
                  )
                }
                disabled={aTrabalhar}
              >
                Aceitar e começar
              </Botao>
              <div className="mt-2 flex gap-2.5">
                <Botao variante="secundario" className="h-12 flex-[1.4]" onClick={() => router.push(`/deals/${id}`)}>
                  Pedir mais detalhe
                </Botao>
                <button
                  onClick={() => setARecusar(true)}
                  disabled={aTrabalhar}
                  className="h-12 flex-1 rounded-full text-[14px] font-[900] text-danger disabled:opacity-45"
                >
                  Recusar
                </button>
              </div>
              <p className="mt-2 text-center text-[11px] font-[700] text-dim">
                Ao recusares, o valor volta ao comprador. Recusar não conta na taxa de resposta.
              </p>
            </>
          ) : podeEntregar ? (
            <>
              <Botao
                bloco
                onClick={() =>
                  void agir(
                    () =>
                      api(`/deals/${deal.id}/deliveries`, {
                        method: 'POST',
                        actorUserId: userId,
                        body: { note: nota.trim() || 'Trabalho entregue.' },
                      }),
                    `/deals/${deal.id}`,
                  )
                }
                disabled={aTrabalhar || !nota.trim()}
              >
                Entregar trabalho
              </Botao>
              <p className="mt-2 text-center text-[11px] font-[700] text-dim">
                O comprador aprova e só aí o valor entra na tua carteira.
              </p>
            </>
          ) : (
            <Botao bloco className="h-14" onClick={() => router.push(`/deals/${deal.id}`)}>
              Voltar à conversa
            </Botao>
          )}
        </>
      }
    >
      <DeliveryTimeline deal={deal} />
      <p className="algarismos mb-2.5 text-center text-[9.5px] font-extrabold uppercase tracking-[.14em] text-dim">{new Date(deal.createdAt).toLocaleString('pt-AO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
      <div className="anima-sobe max-w-[88%] rounded-[6px_22px_22px_22px] border border-line bg-surface px-3.5 py-3"><p className="text-[13.5px] font-bold leading-[1.55] whitespace-pre-line [text-wrap:pretty]">{deal.brief ?? 'Sem briefing escrito.'}</p></div>
      <DeliveryTicket deal={deal} now={now} />

      {podeEntregar ? (
        <div className="mt-2.5">
          <div className="mb-[7px]">
            <Rotulo>A tua entrega</Rotulo>
          </div>
          <textarea
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            rows={4}
            maxLength={4000}
            placeholder="Diz o que entregaste. Os ficheiros chegam com F3."
            aria-label="A tua entrega"
            className="w-full resize-none rounded-[18px] border border-line bg-wash px-3.5 py-3 text-[13.5px] font-[700] leading-[1.5] text-ink outline-none placeholder:text-dim"
          />
        </div>
      ) : null}

      {podeDecidir ? (
        <div className="mt-2.5 flex items-start gap-2.5 rounded-[20px] border border-line bg-wash p-3.5">
          <span className="mt-1.5 size-2 shrink-0 rounded-full bg-lime" />
          <p className="text-[12.5px] font-[700] leading-[1.5] text-dim">
            O valor já está retido na NaDM. Se aceitares, podes trabalhar com a garantia de que
            o dinheiro está lá.
          </p>
        </div>
      ) : null}
    {aRecusar ? (
        <ConfirmSheet
          title="Recusar o pedido"
          confirmLabel="Recusar e devolver"
          cancelLabel="Voltar ao pedido"
          busy={aTrabalhar}
          onCancel={() => setARecusar(false)}
          onConfirm={() =>
            void agir(
              () =>
                api(`/deals/${deal.id}/decline`, {
                  method: 'POST',
                  actorUserId: userId,
                  body: { reason: motivo.trim() || null },
                }),
              `/deals/${deal.id}`,
            )
          }
        >
          <p>
            O valor retido volta inteiro para o comprador e o pedido fecha. Não há como voltar
            atrás.
          </p>
          <textarea
            value={motivo}
            onChange={(evento) => setMotivo(evento.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="Queres dizer porquê? (opcional)"
            aria-label="Motivo da recusa"
            className="mt-3 w-full resize-none rounded-[18px] border border-line bg-surface px-3.5 py-3 text-[13px] font-[700] text-ink placeholder:text-dim"
          />
        </ConfirmSheet>
      ) : null}

    </Screen>
  );
}
