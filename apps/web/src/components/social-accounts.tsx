'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { SOCIAL_NETWORKS, formatFollowers, socialErrorMessage, supportedSocialPlatforms, type SocialAccount, type SocialAccountsResponse, type SocialPlatform } from '@/lib/social-accounts';
import { CreatorField, CreatorNotice, creatorField } from './creator-ui';
import { Icon } from './icon';

export function SocialAccountsEditor({ userId }: { userId: string }) {
  const [result, setResult] = useState<SocialAccountsResponse | null>(null);
  const [handles, setHandles] = useState<Partial<Record<SocialPlatform, string>>>({});
  const [busy, setBusy] = useState<SocialPlatform | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    setResult(null); setError(null);
    api<SocialAccountsResponse>('/profiles/me/social-accounts', { actorUserId: userId }).then(data => {
      if (!active) return;
      setResult(data); setHandles(Object.fromEntries(data.accounts.map(account => [account.platform, account.handle ? `@${account.handle}` : ''])));
    }).catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'Não foi possível abrir as redes.'); });
    return () => { active = false; };
  }, [userId, version]);
  useEffect(() => {
    const pending = result?.accounts.filter(account => account.status === 'PENDING') ?? [];
    if (!pending.length || !result?.available) return;
    let active = true;
    const timer = setTimeout(async () => {
      const responses = await Promise.allSettled(pending.map(account => api<SocialAccount>(`/profiles/me/social-accounts/${account.platform}/poll`, { actorUserId: userId, method: 'POST' })));
      if (!active) return;
      setResult(current => current && { ...current, accounts: current.accounts.map(account => {
        const response = responses[pending.findIndex(item => item.platform === account.platform)];
        return response?.status === 'fulfilled' && response.value.handle === account.handle ? response.value : account;
      }) });
    }, 5_000);
    return () => { active = false; clearTimeout(timer); };
  }, [result, userId]);
  async function change(platform: SocialPlatform, remove = false) {
    if (busy) return;
    setBusy(platform); setError(null); setNotice(null);
    try {
      if (remove) {
        await api(`/profiles/me/social-accounts/${platform}`, { actorUserId: userId, method: 'DELETE' });
        setResult(current => current && { ...current, accounts: current.accounts.map(account => account.platform === platform ? { ...account, status: 'DISCONNECTED', handle: null, profileUrl: null, followers: null, collectedAt: null, errorCode: null } : account) });
        setHandles(current => ({ ...current, [platform]: '' })); setNotice('Rede removida do teu perfil.');
      } else {
        const account = await api<SocialAccount>(`/profiles/me/social-accounts/${platform}/refresh`, { actorUserId: userId, method: 'POST', body: { handle: handles[platform]?.trim() } });
        setResult(current => current && { ...current, accounts: [...current.accounts.filter(item => item.platform !== platform), account] });
        setHandles(current => ({ ...current, [platform]: account.handle ? `@${account.handle}` : '' }));
        setNotice(account.status === 'PENDING' ? 'Conta guardada. A contagem continua em segundo plano; podes sair deste ecrã.' : account.status === 'READY' ? 'A contagem guardada ainda está actualizada.' : socialErrorMessage(account.errorCode));
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível actualizar esta rede.'); }
    finally { setBusy(null); }
  }
  return <section className="social-editor v4-rise mt-5 rounded-[24px] border border-line bg-surface p-4" aria-labelledby="social-editor-title">
    <h2 id="social-editor-title" className="text-[16px] font-[1000]">As tuas redes, num só perfil</h2>
    <p className="mt-1.5 text-[11.5px] leading-relaxed font-bold text-dim">Indica o teu @ público e actualiza quando quiseres. As redes são guardadas aqui, separadamente das restantes alterações.</p>
    {!result && !error && <p role="status" className="mt-3 text-[12px] text-dim">A abrir as redes…</p>}
    {result?.available === false && <CreatorNotice>A consulta de seguidores ainda não tem um fornecedor configurado no servidor. Não mostramos contagens simuladas.</CreatorNotice>}
    {result && SOCIAL_NETWORKS.map(network => {
      const account = result.accounts.find(item => item.platform === network.key);
      const pending = account?.status === 'PENDING';
      const supported = supportedSocialPlatforms(result).includes(network.key);
      return <form key={network.key} className="border-b border-line pb-4 last:border-0" onSubmit={event => { event.preventDefault(); void change(network.key); }}>
        <CreatorField label={`${network.label} · nome de utilizador`}><span className="relative block"><Icon name={network.key} className="pointer-events-none absolute top-3.5 left-3.5 size-[18px] text-dim" /><input className={`${creatorField} pl-10`} value={handles[network.key] ?? ''} maxLength={network.maxLength} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="@teu.nome" onChange={event => setHandles(current => ({ ...current, [network.key]: event.target.value }))} /></span></CreatorField>
        <div className="mt-2 flex items-center gap-2"><button className="toque min-h-11 flex-1 rounded-full bg-lime px-3 text-[12px] font-[1000] text-lime-ink disabled:opacity-40" disabled={!!busy || !supported || !handles[network.key]?.trim() || pending} type="submit">{busy === network.key ? 'A guardar…' : pending ? 'A consultar…' : account?.handle ? 'Actualizar seguidores' : 'Consultar seguidores'}</button>{account?.handle && <button type="button" className="toque min-h-11 rounded-full border border-line px-3 text-[12px] font-extrabold" disabled={!!busy} onClick={() => void change(network.key, true)}>Remover {network.label}</button>}</div>
        {!supported && <p className="mt-2 text-[10.5px] font-bold text-dim">Contagem ainda não configurada para {network.label}.</p>}
        {account?.followers !== null && account?.followers !== undefined && <p className="mt-2 text-[13px] font-[900]">{formatFollowers(account.followers)} seguidores <span className="text-[10px] font-bold text-dim">· {account.collectedAt ? new Date(account.collectedAt).toLocaleDateString('pt-AO') : ''}</span></p>}
        {pending && <p role="status" className="mt-2 text-[11px] font-bold text-dim">A consultar em segundo plano. Podes continuar e voltar mais tarde.</p>}
        {account?.status === 'FAILED' && <CreatorNotice error>{socialErrorMessage(account.errorCode)}</CreatorNotice>}
      </form>;
    })}
    {error && <CreatorNotice error>{error}</CreatorNotice>}
    {!result && error && <button type="button" className="mt-2 min-h-11 text-[12px] font-extrabold text-lime-text" onClick={() => setVersion(value => value + 1)}>Tentar novamente</button>}
    {notice && <CreatorNotice>{notice}</CreatorNotice>}
    <p className="mt-3 text-[10.5px] leading-relaxed font-bold text-dim">Consulta de dados públicos pelos fornecedores configurados, com cache partilhada. Não verifica a titularidade da conta nem soma pessoas únicas.</p>
  </section>;
}

export function SocialReachDetails({ accounts, own, error }: { accounts: SocialAccount[]; own: boolean; error?: string | null }) {
  return <div className="border-t border-line pt-3">
    {error ? <p className="text-[11px] font-bold text-dim">Não foi possível carregar o alcance. Tenta novamente mais tarde.</p> : accounts.length === 0 ? <p className="text-[11px] font-bold text-dim">Ainda não existem contagens públicas de seguidores neste perfil.</p> : <ul className="space-y-2">{accounts.map(account => <li key={account.platform} className="flex items-center gap-2 text-[11px] font-extrabold"><Icon name={account.platform} className="size-4 shrink-0 text-dim" /><span className="min-w-0 flex-1">{account.profileUrl && <a className="block truncate text-lime-text" href={account.profileUrl} target="_blank" rel="noopener noreferrer">@{account.handle}</a>}<span className="block text-[9.5px] font-bold text-dim">{account.collectedAt ? `Consultado em ${new Date(account.collectedAt).toLocaleDateString('pt-AO')}` : account.status === 'PENDING' ? 'Consulta em curso' : 'Contagem indisponível'}</span></span><span className="algarismos">{account.followers !== null ? formatFollowers(account.followers) : '—'}</span></li>)}</ul>}
    <p className="mt-2 text-[10px] leading-relaxed font-bold text-dim">Soma das redes indicadas pelo criador; pode incluir as mesmas pessoas. Dados públicos, sem verificação de titularidade.</p>
    {own && <Link href="/estudio/perfil?tab=appearance" className="mt-2 inline-flex min-h-11 items-center gap-1 text-[11px] font-[1000] text-lime-text">Gerir as minhas redes <Icon name="arrow" className="size-3" /></Link>}
  </div>;
}
