'use client';

import Link from 'next/link';
import { useSession } from '@/lib/session';
import { useResource, type DirectConversation } from '@/lib/viewer-data';
import { LoadError } from './viewer-ui';
import { ACarregar } from './states';
import { Vazio } from './ui';
import { ProgressAvatar } from './design-v4';

export function DirectThreads({ search = '' }: { search?: string }) {
  const { ready, userId } = useSession();
  const resource = useResource<{ data: DirectConversation[] }>(ready && userId ? '/direct-conversations' : null, userId);
  if (resource.loading) return <ACarregar />;
  if (resource.error) return <LoadError message={resource.error} retry={resource.retry} />;
  const threads = (resource.data?.data ?? []).filter(thread => (thread.viewerRole === 'creator' ? thread.buyer?.displayName : thread.creator?.displayName)?.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  return threads.length ? <div className="v4-rise space-y-2">{threads.map(thread => {
    const name = (thread.viewerRole === 'creator' ? thread.buyer?.displayName : thread.creator?.displayName) ?? 'Conversa';
    return <Link key={thread.id} href={`/conversas/${thread.id}`} className="flex items-center gap-3 rounded-[22px] border border-line bg-surface p-3"><ProgressAvatar name={name} url={thread.viewerRole === 'buyer' ? thread.creator?.avatarUrl : null} /><span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-[900]">{name}</span><span className="mt-1 block truncate text-[12px] font-bold text-dim">{thread.messages.at(-1)?.body ?? 'Abrir conversa'}</span><span className="mt-1 block text-[10px] font-extrabold text-lime-text">{thread.viewerRole === 'creator' ? 'Responder' : thread.canSendFree ? 'Mensagem grátis disponível' : thread.nextFreeAt ? `Próxima grátis · ${new Date(thread.nextFreeAt).toLocaleDateString('pt-AO')}` : 'A aguardar'}</span></span><span className="text-[10px] font-bold text-dim">{thread.lastMessageAt ? new Date(thread.lastMessageAt).toLocaleDateString('pt-AO', { day: 'numeric', month: 'short' }) : ''}</span></Link>;
  })}</div> : <Vazio titulo={search ? 'Sem resultados' : 'Ainda sem mensagens'} texto={search ? 'Experimenta outro nome.' : 'As mensagens diretas aparecem aqui, separadas dos pedidos pagos.'} />;
}
