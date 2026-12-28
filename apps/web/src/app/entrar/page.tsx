'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AppSheet } from '@/components/app-sheet';
import { Flor } from '@/components/flor';
import { Icon, type IconName } from '@/components/icon';
import { Screen } from '@/components/screen';
import { useTheme } from '@/components/theme-provider';
import { Botao } from '@/components/ui';
import { safeNext } from '@/lib/navigation';
import { useSession } from '@/lib/session';

/**
 * P21 do design 6: o Instagram continua a ser o botão grande, e o resto passa a
 * uma fila de mosaicos — número, TikTok, Facebook, Google. Nenhum deles entra:
 * autenticação é DP-01 e não existe. O número encaminha para o registo com SMS;
 * os restantes métodos dizem que ainda não estão disponíveis.
 */
const TILES: { name: string; icon: IconName; label: string }[] = [
  { name: 'A entrada pelo número', icon: 'phone', label: 'Número' },
  { name: 'A entrada com TikTok', icon: 'tiktok', label: 'TikTok' },
  { name: 'A entrada com Facebook', icon: 'facebook', label: 'Facebook' },
  { name: 'A entrada com Google', icon: 'google', label: 'Google' },
];

export default function EntrarPage() {
  const router = useRouter();
  const { setUserId, setMode } = useSession();
  const { theme, setTheme } = useTheme();
  const [step, setStep] = useState<'choose' | 'phone'>('choose');
  const [notice, setNotice] = useState('');
  const [demo, setDemo] = useState(false);
  const [next, setNext] = useState('/');
  useEffect(() => setNext(safeNext(new URLSearchParams(window.location.search).get('next'))), []);
  function unavailable(method: string) {
    setNotice(method + ' ainda não está disponível nesta demonstração. Podes explorar com uma conta de teste.');
  }
  const dialogs = <>
    {notice && <AppSheet title="Ainda não disponível" onClose={() => setNotice('')}><p className="text-[13px] font-bold leading-relaxed text-dim">{notice}</p><Botao bloco className="mt-5" onClick={() => { setNotice(''); setDemo(true); }}>Experimentar a NaDM</Botao></AppSheet>}
    {demo && <AppSheet title="Experimentar a NaDM" onClose={() => setDemo(false)}>
      <p className="mb-4 text-[12.5px] font-bold leading-relaxed text-dim">Escolhe uma conta de demonstração. Não são feitas cobranças reais.</p>
      <div className="flex flex-col gap-2">{[
        { id: '11111111-1111-4111-8111-111111111111', name: 'Entrar como criador', mode: 'creator' as const, icon: 'sparkle' as const },
        { id: '22222222-2222-4222-8222-222222222222', name: 'Entrar como espectador', mode: 'buyer' as const, icon: 'user' as const },
      ].map(person => <button key={person.id} onClick={() => { setUserId(person.id); setMode(person.mode); router.push(next === '/' ? person.mode === 'creator' ? '/estudio' : '/inicio' : next); }} className="social-button"><Icon name={person.icon} className="size-5 text-lime-text" /><span className="flex-1">{person.name}</span><Icon name="arrow" className="size-4" /></button>)}</div>
      <Link href={'/criar-perfil?next=' + encodeURIComponent(next)} className="mt-3 block py-3 text-center text-[13px] font-black text-lime-text">Criar a minha conta de teste</Link>
      <Link href="/descobrir" className="block py-3 text-center text-[13px] font-black text-dim">Explorar sem entrar</Link>
    </AppSheet>}
  </>;

  if (step === 'phone') return <Screen header={<div className="flex items-center gap-3"><button className="icon-button" aria-label="Voltar às formas de entrada" onClick={() => setStep('choose')}><Icon name="back" className="size-[17px]" /></button><h1 className="text-[14.5px] font-[900]">O teu número</h1></div>} contentClassName="!px-5">
    <h2 className="mt-1.5 text-[24px] leading-[1.15] font-[1000] tracking-[-.04em]">Cria a tua conta</h2>
    <p className="mt-2 mb-6 text-[13px] font-bold leading-[1.5] text-dim">Escolhe primeiro o tipo de conta. Confirmamos o teu número por SMS durante o registo.</p>
    <Link href={'/criar-perfil?next=' + encodeURIComponent(next)} className="social-button primary toque"><Icon name="phone" /><span className="flex-1">Criar conta com SMS</span><Icon name="arrow" className="size-4" /></Link>
    <p className="mt-5 text-[12px] font-bold leading-relaxed text-dim">Já tens conta? A entrada numa conta existente depende da autenticação de produção, ainda indisponível nesta demonstração.</p>
  </Screen>;

  return <Screen contentClassName="login-content v7-login-content">
    <button type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Mudar para o tema claro' : 'Mudar para o tema escuro'} className="toque p21-theme"><Icon name={theme === 'dark' ? 'sun' : 'moon'} className="size-4" /></button>

    <section className="v7-login-story">
      <div className="p21-brand"><Flor /><span>NaDM</span></div>

      {/* O P21 móvel mantém o palco; o W10 troca-o pela conversa do catálogo. */}
      <div className="p21-stage" aria-hidden="true">
        <span className="p21-glow" />
        <span className="p21-flower-ring" />
        <span className="p21-flower" />
        <span className="p21-chip-ask"><span /><span>Fazes um vídeo<br />para a minha irmã?</span></span>
        <span className="p21-chip-price algarismos">18 900 Kz · 3 dias</span>
        <span className="p21-chip-held"><Icon name="lock" className="size-[11px]" />retido até à entrega</span>
      </div>

      <div className="v7-login-chat v7-desktop-only" aria-hidden="true">
        <span className="v7-login-message v7-login-message-own"><span>Olá! Fazes vídeos de aniversário?</span><time>11:02</time></span>
        <span className="v7-login-message"><span>Faço sim — 18 000 Kz, entrego em 3 dias. Queres?</span><time>11:04</time></span>
        <span className="v7-login-paid"><Flor />Pago · retido na NaDM até à entrega</span>
      </div>

      <h1 className="p21-headline">A tua DM passa a loja.</h1>
      <p className="p21-sub">Entra com a conta onde já tens público. O perfil fica criado na mesma altura.</p>
    </section>

    <section className="v7-login-auth">
      <h2 className="p21-desktop-title">Entrar ou criar conta</h2>
      <p className="p21-desktop-copy">Não pedimos palavra-passe. Usas uma conta que já tens ou o teu número.</p>
      <button className="toque p21-primary" onClick={() => unavailable('A entrada com Instagram')}>
        <Icon name="instagram" className="size-[21px] shrink-0" />
        <span>Continuar com Instagram</span>
        <span className="p21-primary-arrow"><Icon name="arrow" className="size-4" /></span>
      </button>

      <div className="p21-divider"><span /><span>ou entra com</span><span /></div>
      <div className="p21-tiles">{TILES.map(tile => <button key={tile.label} className="toque p21-tile" onClick={() => tile.icon === 'phone' ? setStep('phone') : unavailable(tile.name)}>
        <span><Icon name={tile.icon} className="size-[17px]" /></span>
        <span>{tile.label}</span>
      </button>)}</div>

      <p className="p21-foot">
        <Icon name="lock" className="size-[13px]" />
        <span>Nunca publicamos em teu nome. <a href="#termos">Termos</a> · <a href="#privacidade">Privacidade</a></span>
      </p>
    </section>
    {dialogs}
  </Screen>;
}
