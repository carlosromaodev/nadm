'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Flor } from './flor';
import { Icon } from './icon';
import { Botao } from './ui';

export interface RegistrationAccount { userId: string; phoneVerified: boolean; developmentOnly: true; }
interface Challenge { challengeId: string; expiresAt: string; resendAt: string; simulated: boolean; demoCode?: string; }
const FIELD = 'algarismos h-14 min-w-0 w-full rounded-[18px] border border-line bg-wash px-4 text-[20px] font-[900] placeholder:text-dim';

/** Confirmação de telefone no registo, não entrada numa conta existente (DP-01). */
export function PhoneRegistration({ displayName, role, onComplete, onBusyChange }: {
  displayName: string; role: 'BUYER' | 'CREATOR'; onComplete: (account: RegistrationAccount) => void; onBusyChange?: (busy: boolean) => void;
}) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const wait = challenge ? Math.max(0, Math.ceil((Date.parse(challenge.resendAt) - now) / 1000)) : 0;
  const expired = Boolean(challenge && Date.parse(challenge.expiresAt) <= now);
  async function send() {
    if (busy || wait || !/^9\d{8}$/.test(phone)) return;
    setBusy(true); onBusyChange?.(true); setError('');
    try {
      const next = await api<Challenge>('/registration/sms', { method: 'POST', body: { phone: '+244' + phone } });
      setChallenge(next); setCode(''); setNow(Date.now());
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível enviar o código.'); }
    finally { setBusy(false); }
  }
  async function confirm() {
    if (busy || !challenge || expired || !/^\d{6}$/.test(code)) return;
    setBusy(true); onBusyChange?.(true); setError('');
    try {
      const account = await api<RegistrationAccount>('/registration/accounts', { method: 'POST',
        body: { challengeId: challenge.challengeId, code, displayName: displayName.trim(), role } });
      onComplete(account);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível confirmar o código.'); }
    finally { setBusy(false); }
  }
  return <div aria-busy={busy}>
    <div className="anima-sobe mb-5 flex items-center gap-3"><span className="flex size-12 shrink-0 items-center justify-center rounded-[18px] bg-surface2"><Flor className="size-7" /></span><p className="text-[13px] font-bold leading-relaxed text-dim">{challenge ? <>Código para <strong className="algarismos text-ink">+244 {phone}</strong>. Não o partilhes.</> : 'Confirma o teu número para criar uma conta nova. Não aparece no teu perfil público.'}</p></div>
    {!challenge ? <form onSubmit={event => { event.preventDefault(); void send(); }} className="anima-sobe">
      <label className="block text-[12px] font-black">Número de telefone<div className="mt-2 flex gap-2"><span className="algarismos flex h-14 items-center rounded-[18px] border border-line bg-wash px-3 font-black">+244</span><input aria-label="Número de telefone" autoFocus type="tel" inputMode="tel" autoComplete="tel-national" value={phone} onChange={event => setPhone(event.target.value.replace(/\D/g, '').slice(0, 9))} placeholder="923 000 000" disabled={busy} className={FIELD} /></div></label>
      <Botao type="submit" bloco className="mt-5" disabled={busy || !/^9\d{8}$/.test(phone)}>{busy ? 'A enviar…' : 'Receber código por SMS'}<Icon name="arrow" className="size-4" /></Botao>
    </form> : <form key={challenge.challengeId} onSubmit={event => { event.preventDefault(); void confirm(); }} className="anima-sobe">
      {challenge.simulated && <p role="status" className="mb-4 rounded-[18px] border border-amber bg-wash p-3 text-[12px] font-bold text-amber">Modo de teste: nenhum SMS foi enviado. Código de demonstração: <strong className="algarismos select-all">{challenge.demoCode}</strong>. Isto não verifica um telefone real.</p>}
      <label className="block text-[12px] font-black">Código de seis dígitos<input autoFocus type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} disabled={busy || expired} placeholder="000000" className={`${FIELD} mt-2 text-center tracking-[.3em]`} /></label>
      <p role="status" className={`mt-2 text-[11.5px] font-bold ${expired ? 'text-amber' : 'text-dim'}`}>{expired ? 'O código expirou. Pede outro para continuar.' : 'Válido durante cinco minutos · até cinco tentativas'}</p>
      <Botao type="submit" bloco className="mt-5" disabled={busy || expired || !/^\d{6}$/.test(code)}>{busy ? 'A confirmar…' : 'Confirmar número e continuar'}</Botao>
      <div className="mt-2 flex gap-2"><button type="button" disabled={busy || wait > 0} onClick={() => void send()} className="toque min-h-11 flex-1 text-[12px] font-black text-lime-text disabled:text-dim">{wait ? `Reenviar em ${wait}s` : 'Reenviar código'}</button><button type="button" disabled={busy} onClick={() => { setChallenge(null); setError(''); setCode(''); }} className="toque min-h-11 flex-1 text-[12px] font-black text-dim">Alterar número</button></div>
    </form>}
    {error && <p role="alert" className="mt-3 rounded-[18px] border border-danger p-3 text-[12px] font-bold text-danger">{error}</p>}
    <p className="mt-4 flex items-start gap-2 text-[11px] font-bold leading-relaxed text-dim"><Icon name="lock" className="mt-0.5 size-3.5 shrink-0" />Ambiente de desenvolvimento. Confirmar o número não valida a identidade e não inicia sessão numa conta existente.</p>
  </div>;
}
