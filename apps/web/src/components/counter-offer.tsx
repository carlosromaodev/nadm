'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type DealDetail } from '@/lib/api';
import { formatMoney, type MoneyValue } from '@/lib/money';
import { counterPriceMinor } from '@/lib/counter-offer';
import { useSession } from '@/lib/session';
import { Botao } from './ui';
import { ConfirmSheet } from './confirm-sheet';

type Intent = { intentId: string; provider: string; status: string };

export function CounterOfferPanel({ deal, reload }: { deal: DealDetail; reload: () => void }) {
  const { userId } = useSession();
  const [price, setPrice] = useState((BigInt(deal.price.amount) / 100n).toString() + ',' + (BigInt(deal.price.amount) % 100n).toString().padStart(2, '0'));
  const [hours, setHours] = useState(String(deal.offer.slaHours));
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [confirm, setConfirm] = useState<'send' | 'accept' | 'decline' | null>(null);
  const [topUp, setTopUp] = useState<MoneyValue | null>(null);
  const [phone, setPhone] = useState('');
  const [intent, setIntent] = useState<Intent | null>(null);
  const [attempt, setAttempt] = useState('initial');
  const pending = deal.counterOffers?.find(offer => offer.status === 'PENDING');
  const storageKey = `nadm.top-up.${userId}.${deal.id}.${pending?.id ?? 'none'}`;
  const priceMinor = counterPriceMinor(price);
  const valid = priceMinor && /^\d+$/.test(hours) && Number(hours) >= 1 && Number(hours) <= 2160 && (priceMinor !== deal.price.amount || Number(hours) !== deal.offer.slaHours);
  const applyIntent = useCallback((value: Intent) => {
    setIntent(value);
    try { localStorage.setItem(storageKey, JSON.stringify(value)); } catch { /* Metadata only, never payment authority. */ }
  }, [storageKey]);
  useEffect(() => {
    if (!userId || !pending || deal.viewerRole !== 'buyer') return;
    let live = true;
    try {
      setAttempt(localStorage.getItem(storageKey + '.attempt') ?? 'initial');
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as Intent | null;
      if (saved?.intentId) void api<Intent>(`/deals/${deal.id}/payments/${saved.intentId}`, { actorUserId: userId }).then(value => { if (live) applyIntent(value); }).catch(() => { if (live) { setIntent(saved); setError('Não foi possível verificar o reforço anterior. Confirma o estado antes de voltar a pagar.'); } });
    } catch { /* Ignore corrupt browser metadata. */ }
    return () => { live = false; };
  }, [storageKey, userId, deal.id, pending?.id, deal.viewerRole, applyIntent]);
  const check = useCallback(async () => {
    if (!intent || !userId) return;
    try { const value = await api<Intent>(`/deals/${deal.id}/payments/${intent.intentId}`, { actorUserId: userId }); applyIntent(value); setError(''); if (value.status === 'CAPTURED') reload(); }
    catch { setError('Sem confirmação de rede. Não inicies outro pagamento.'); }
  }, [intent, userId, deal.id, applyIntent, reload]);
  useEffect(() => {
    if (!intent || !['PENDING', 'CREATED'].includes(intent.status)) return;
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void check(); }, 4000);
    return () => clearInterval(timer);
  }, [intent, check]);
  async function run(action: () => Promise<void>) {
    if (lock.current || !userId) return;
    lock.current = true; setBusy(true); setError('');
    try { await action(); setConfirm(null); }
    catch (reason) { setConfirm(null); setError(reason instanceof Error ? reason.message : 'Não foi possível concluir. Tenta novamente.'); }
    finally { lock.current = false; setBusy(false); }
  }
  const creatorCanOffer = deal.viewerRole === 'creator' && deal.status === 'PROPOSED' && deal.escrowStatus === 'HELD' && !deal.dispute;
  return <div className="v4-rise mx-auto max-w-2xl space-y-4">
    <section className="v4-card"><p className="rotulo">{pending ? 'Contraproposta' : 'Acordo original'}</p><h2 className="mt-2 text-[20px] font-[1000] tracking-[-.03em]">{deal.offer.title}</h2><div className="mt-4 grid grid-cols-3 gap-2 text-xs"><span className="text-dim">Condições</span><b className="text-right text-dim">Original</b><b className="text-right text-lime-text">{pending ? 'Proposta' : 'Atual'}</b><span>Preço</span><span className={`text-right ${pending ? 'line-through text-dim' : ''}`}>{formatMoney(deal.price)}</span><b className="text-right">{formatMoney(pending?.price ?? deal.price)}</b><span>Prazo</span><span className="text-right text-dim">{deal.offer.slaHours}h</span><b className="text-right">{pending?.slaHours ?? deal.offer.slaHours}h</b></div>{pending?.message && <p className="mt-4 whitespace-pre-wrap rounded-2xl bg-wash p-3 text-[13px] font-bold">{pending.message}</p>}{pending && <p className="mt-3 text-[11px] font-bold text-amber">Resposta até {new Date(pending.expiresAt).toLocaleString('pt-AO')}</p>}</section>
    {creatorCanOffer && <section className="v4-card !border-lime"><h3 className="text-[17px] font-[1000]">Ajustar preço ou prazo</h3><p className="mt-1 text-xs leading-relaxed text-dim">O cliente revê as condições antes de aceitar. O dinheiro continua retido.</p><div className="mt-4 grid grid-cols-2 gap-3"><label className="text-xs font-[900]">Preço · Kz<input inputMode="decimal" aria-label="Preço da contraproposta" value={price} onChange={event => setPrice(event.target.value)} maxLength={16} className="v4-field" /></label><label className="text-xs font-[900]">Prazo · horas<input type="number" min={1} max={2160} aria-label="Prazo da contraproposta" value={hours} onChange={event => setHours(event.target.value)} className="v4-field" /></label></div><label className="mt-4 block text-xs font-[900]">Explica o ajuste<textarea value={message} onChange={event => setMessage(event.target.value)} maxLength={2000} rows={3} className="v4-field" placeholder="O que muda nesta proposta?" /></label><p className="my-3 text-[11px] leading-relaxed text-dim">Preço sem taxa. O servidor calcula o total e qualquer diferença no momento da aceitação.</p><Botao bloco disabled={busy || !valid} onClick={() => setConfirm('send')}>Rever e enviar proposta</Botao></section>}
    {pending && deal.viewerRole === 'creator' && <p className="v4-notice">Proposta enviada. Aguarda a decisão do cliente nesta conversa.</p>}
    {pending && deal.viewerRole === 'buyer' && !topUp && !intent && <><Botao bloco disabled={busy} onClick={() => setConfirm('accept')}>Aceitar novas condições</Botao><Botao bloco variante="secundario" disabled={busy} onClick={() => setConfirm('decline')}>Recusar e cancelar pedido</Botao><p className="v4-notice">Na versão atual, recusar encerra o pedido e devolve o valor retido. Manter o acordo original ou enviar uma segunda proposta ainda não está disponível.</p></>}
    {topUp && !intent && <section className="v4-card"><p className="rotulo">Pagar apenas a diferença</p><p className="algarismos mt-2 text-[30px] font-[1000] text-lime-text">{formatMoney(topUp)}</p><p className="mt-1 text-xs text-dim">Valor confirmado pelo servidor, com taxa. O pagamento anterior mantém-se retido.</p><label className="mt-4 block text-xs font-[900]">Número MULTICAIXA Express<input type="tel" inputMode="tel" placeholder="923000000" aria-label="Número Express" maxLength={9} value={phone} onChange={event => setPhone(event.target.value.replace(/\D/g, '').slice(0, 9))} className="v4-field" /></label><Botao bloco className="mt-4" disabled={busy || !/^9\d{8}$/.test(phone)} onClick={() => void run(async () => { applyIntent(await api<Intent>(`/deals/${deal.id}/counter-offers/top-up`, { method: 'POST', actorUserId: userId, idempotencyKey: `topup-${pending?.id}-${attempt}`, body: { payerPhone: '+244' + phone } })); })}>{busy ? 'A confirmar…' : 'Pagar diferença'}</Botao></section>}
    {intent && <section className="v4-card" role="status"><h3 className="text-lg font-[1000]">{intent.status === 'CAPTURED' ? 'Diferença confirmada' : ['FAILED', 'EXPIRED'].includes(intent.status) ? 'O pagamento não foi concluído' : 'A aguardar confirmação'}</h3><p className="my-3 text-xs leading-relaxed text-dim">Podes sair e voltar. O servidor confirma o mesmo pagamento antes de alterar o pedido.</p>{['FAILED', 'EXPIRED'].includes(intent.status) ? <Botao bloco disabled={busy} onClick={() => { const nextAttempt = crypto.randomUUID(); try { localStorage.setItem(storageKey + '.attempt', nextAttempt); localStorage.removeItem(storageKey); } catch { setError('Não foi possível guardar uma nova tentativa neste navegador. Verifica o pagamento anterior antes de continuar.'); return; } setAttempt(nextAttempt); setIntent(null); }}>Tentar novamente</Botao> : intent.status !== 'CAPTURED' && <Botao bloco variante="secundario" disabled={busy} onClick={() => void check()}>Verificar pagamento</Botao>}{intent.provider === 'fake' && ['CREATED', 'PENDING'].includes(intent.status) && <Botao bloco className="mt-3" variante="secundario" disabled={busy} onClick={() => void run(async () => { await api(`/deals/${deal.id}/payments/${intent.intentId}/simulate`, { method: 'POST', actorUserId: userId }); await check(); })}>Confirmar teste · sem dinheiro real</Botao>}</section>}
    {!pending && !creatorCanOffer && <p className="v4-notice">Não há contraproposta pendente. Consulta o acordo e o histórico na conversa.</p>}
    {error && <p role="alert" className="rounded-2xl border border-danger p-3 text-sm text-danger">{error}</p>}
    <Link href={`/deals/${deal.id}`} className="block py-3 text-center text-xs font-[900] text-lime-text">Voltar à conversa</Link>
    {confirm && <ConfirmSheet title={confirm === 'send' ? 'Enviar contraproposta?' : confirm === 'accept' ? 'Aceitar as novas condições?' : 'Cancelar e devolver o valor?'} confirmLabel={confirm === 'send' ? 'Enviar proposta' : confirm === 'accept' ? 'Aceitar' : 'Recusar e cancelar'} cancelLabel="Voltar" busy={busy} onCancel={() => { if (!busy) setConfirm(null); }} onConfirm={() => void run(async () => {
      if (confirm === 'send') { await api(`/deals/${deal.id}/counter-offers`, { method: 'POST', actorUserId: userId, body: { priceMinor, slaHours: Number(hours), message: message.trim() || null } }); reload(); }
      else if (confirm === 'accept') { const result = await api<{ topUp: MoneyValue | null }>(`/deals/${deal.id}/counter-offers/accept`, { method: 'POST', actorUserId: userId }); setTopUp(result.topUp); if (!result.topUp) reload(); }
      else { await api(`/deals/${deal.id}/counter-offers/decline`, { method: 'POST', actorUserId: userId }); reload(); }
    })}><p className="text-sm leading-relaxed text-dim">{confirm === 'send' ? `${priceMinor ? formatMoney({ amount: priceMinor, currency: deal.price.currency }) : ''} · ${hours} horas. O cliente terá de aceitar este ajuste.` : confirm === 'accept' ? 'Se o total aumentar, pagarás apenas a diferença indicada pelo servidor. Se diminuir, o servidor trata da devolução aplicável.' : 'Esta ação encerra o pedido e solicita a devolução do valor retido. Não mantém a oferta original.'}</p></ConfirmSheet>}
  </div>;
}
