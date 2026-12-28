import { STEP_NAMES, type Step } from '@/lib/onboarding';
import type { ReactNode } from 'react';
import { Flor } from './flor';
import { Icon, type IconName } from './icon';

/** P22: uma flor por passo, e não o agrupamento em barras da versão anterior. */
export function OnboardingProgress({ step, total }: { step: number; total: number }) {
  return <div className="p22-progress" aria-label={`Passo ${step} de ${total}`}>
    <span className="p22-progress-track" aria-hidden="true" />
    <span className="p22-progress-track is-filled" aria-hidden="true" style={{ width: `calc((100% - 20px) * ${(step - 1) / Math.max(1, total - 1)})` }} />
    {Array.from({ length: total }, (_, index) => <Flor key={index} className={`p22-progress-flower ${index < step ? 'is-filled' : ''} ${index + 1 === step ? 'is-current' : ''}`} fill={index < step ? 'var(--color-lime)' : 'var(--color-bg)'} />)}
  </div>;
}

/** O desenho cresce com o rascunho real; a foto é apenas a prévia local escolhida. */
export function ProfileBuild({ name, handle, offer, receiving, photoUrl, active }: {
  name: string; handle: string; offer: string | null; receiving: string | null;
  photoUrl?: string | null;
  active: 'photo' | 'name' | 'link' | 'offer' | 'receiving' | null;
}) {
  return <aside className="p22-profile-build" aria-label="Prévia do teu perfil em construção">
    <Flor className="p22-build-watermark" />
    <span className={`p22-build-avatar ${photoUrl || name ? 'is-filled' : ''} ${active === 'photo' ? 'is-active' : ''}`} aria-hidden="true">
      {photoUrl ? <img src={photoUrl} alt="" /> : name ? name.trim().charAt(0).toUpperCase() : null}
    </span>
    <div className="p22-build-details">
      {name ? <p className="p22-build-name p22-stamp" key={name}>{name}</p> : <span className={`p22-build-placeholder ${active === 'name' ? 'is-active' : ''}`} style={{ minWidth: 118 }} aria-label="Nome por preencher" />}
      {handle ? <p className="p22-build-link">nadm.ao/{handle}</p> : <p className={`p22-build-link is-empty ${active === 'link' ? 'is-active' : ''}`}>nadm.ao/…</p>}
      <div className="p22-build-pills">
        <span className={`p22-build-pill ${offer ? 'is-filled' : active === 'offer' ? 'is-active' : ''}`}>{offer ?? 'primeira oferta'}</span>
        <span className={`p22-build-pill ${receiving ? 'is-filled' : active === 'receiving' ? 'is-active' : ''}`}>{receiving ?? 'onde recebes'}</span>
      </div>
    </div>
    <span className="p22-build-caption">o teu perfil</span>
  </aside>;
}

export function OnboardingNote({ icon = 'lock', children, warning = false }: { icon?: IconName; children: ReactNode; warning?: boolean }) {
  return <div className={`p22-note ${warning ? 'is-warning' : ''}`}>
    <Icon name={icon} className="size-[15px]" /><div>{children}</div>
  </div>;
}

/** Traços literais dos cartões de conta do ficheiro de design. */
export function AccountChoiceIcon({ kind }: { kind: 'creator' | 'fan' | 'brand' }) {
  const path = kind === 'creator'
    ? 'M4.2 8h15.6 M6.6 8V6a2 2 0 0 1 2-2h6.8a2 2 0 0 1 2 2v2 M5.6 8h12.8l-1 11.8H6.6z'
    : kind === 'fan'
      ? 'M12 19.6S4.4 15.2 4.4 10.2a3.9 3.9 0 0 1 7.6-1.3 3.9 3.9 0 0 1 7.6 1.3c0 5-7.6 9.4-7.6 9.4Z'
      : 'M4.6 9.4h3.4l6-3.4v12l-6-3.4H4.6z M17.4 9.4a4 4 0 0 1 0 5.2';
  return <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>;
}

/**
 * A coluna esquerda do registo em secretária (v8, quadro `criar`).
 *
 * O quadro do telemóvel mostra um passo de cada vez; o do computador põe a lista
 * toda à esquerda, com o passo actual em destaque. Quem está a meio de onze
 * passos precisa de ver quantos faltam e o que são — é a diferença entre
 * desistir e continuar.
 */
export function OnboardingSteps({ steps, current }: { steps: Step[]; current: Step }) {
  const index = steps.indexOf(current);
  return <ol className="p22-steps" aria-label="Passos do registo">
    {steps.map((step, position) => {
      const estado = position < index ? 'feito' : position === index ? 'agora' : 'por-fazer';
      return <li key={step} className={`p22-step-line is-${estado}`} aria-current={position === index ? 'step' : undefined}>
        <i aria-hidden="true" />
        <span>{STEP_NAMES[step]}</span>
      </li>;
    })}
  </ol>;
}
