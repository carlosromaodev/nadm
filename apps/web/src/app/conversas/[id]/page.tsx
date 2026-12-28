'use client';

import { useParams } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Screen, TituloComVolta } from '@/components/screen';
import { Icon } from '@/components/icon';
import { ACarregar } from '@/components/states';
import { LoadError } from '@/components/viewer-ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { errorMessage, type DirectConversation } from '@/lib/viewer-data';

export default function DirectThreadPage() {
  const { id } = useParams<{ id: string }>();
  const { userId } = useSession();
  const [thread, setThread] = useState<DirectConversation | null>(null);
  const [error, setError] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const clientId = useRef<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    const load = () => api<DirectConversation>(`/direct-conversations/${id}`, { actorUserId: userId }).then(value => { if (live) { setThread(value); setError(''); } }).catch(reason => { if (live) setError(errorMessage(reason)); });
    void load();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 10000);
    return () => { live = false; clearInterval(timer); };
  }, [id, userId, attempt]);
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [thread?.messages.length]);
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!userId || !body.trim() || busy) return;
    setBusy(true); setError(''); clientId.current ??= crypto.randomUUID();
    try {
      await api(`/direct-conversations/${id}/messages`, { method: 'POST', actorUserId: userId, body: { body: body.trim(), clientId: clientId.current } });
      setBody(''); clientId.current = null; setAttempt(value => value + 1);
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }
  const canSend = thread && (thread.viewerRole === 'creator' || thread.canSendFree);
  return <Screen header={<TituloComVolta voltarPara={thread?.viewerRole === 'creator' ? '/estudio/caixa' : '/conversas'} titulo={(thread?.viewerRole === 'creator' ? thread.buyer?.displayName : thread?.creator?.displayName) ?? 'Conversa'} subtitulo="Mensagem direta · sem pedido pago" />} footer={thread && <><p className="mb-2 text-center text-[10px] font-bold text-dim">{canSend ? thread.viewerRole === 'creator' ? 'Responde à mensagem do teu cliente.' : 'Uma mensagem grátis por semana, sem prazo de resposta.' : `Próxima mensagem grátis: ${thread.nextFreeAt ? new Date(thread.nextFreeAt).toLocaleString('pt-AO') : 'a confirmar'}`}</p><form onSubmit={send} className="flex items-center gap-2"><input aria-label="Mensagem" placeholder={canSend ? 'Escreve uma mensagem…' : 'Mensagem grátis indisponível'} maxLength={1200} disabled={!canSend || busy} value={body} onChange={event => { setBody(event.target.value); clientId.current = null; }} className="v4-field !mt-0 !rounded-full" /><button aria-label="Enviar mensagem" disabled={!canSend || busy || !body.trim()} className="flex size-12 shrink-0 items-center justify-center rounded-full bg-lime text-lime-ink disabled:opacity-40"><Icon name="send" /></button></form></>}>
    {error && <LoadError message={error} retry={() => setAttempt(value => value + 1)} />}{!thread && !error ? <ACarregar /> : <div className="mx-auto flex max-w-3xl flex-col gap-3 py-3">{thread?.messages.map(message => <article key={message.id} className={`max-w-[85%] rounded-[22px] p-3.5 text-[13px] leading-relaxed font-bold ${message.senderUserId === userId ? 'self-end rounded-br-md bg-lime text-lime-ink' : 'self-start rounded-bl-md border border-line bg-surface'}`}><p className="whitespace-pre-wrap break-words">{message.body}</p><time className="mt-1 block text-right text-[9px] opacity-65" dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' })}</time></article>)}<div ref={bottom} /></div>}
  </Screen>;
}
