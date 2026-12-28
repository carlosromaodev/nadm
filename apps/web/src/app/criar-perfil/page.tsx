'use client';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useRouter } from 'next/navigation';
import { AppSheet } from '@/components/app-sheet';
import { PhoneRegistration } from '@/components/phone-registration';
import { Flor } from '@/components/flor';
import { AccountChoiceIcon, OnboardingNote, OnboardingProgress, OnboardingSteps, ProfileBuild } from '@/components/onboarding-fidelity';
import { Screen } from '@/components/screen';
import { Icon, type IconName } from '@/components/icon';
import { useTheme } from '@/components/theme-provider';
import { Botao, LinkBotao, Rotulo } from '@/components/ui';
import { api, ApiError, type PublicProfile } from '@/lib/api';
import { TAX_ID_PATTERN, writeBrandAccount } from '@/lib/brand-account';
import { formatMoney } from '@/lib/money';
import { safeNext } from '@/lib/navigation';
import {
  ACCOUNT_KINDS, AUDIENCE_LABELS, CONTINUE_LABEL, MAX_NICHES, NICHES, SECTORS,
  audienceComplete, audienceEmpty, audienceNote, audienceSum, emptyAudience, flowName, flowTotal,
  normalizeIban, ownLabel, progressStep, searchCatalogue, sequenceOf, stepAudience, toggleChoice, validPayoutTarget,
  type AccountKind, type Audience, type AudienceGroup, type PayoutChoice, type Step,
} from '@/lib/onboarding';
import {
  SOCIAL_NETWORKS, formatFollowers, socialErrorMessage, socialNetwork, supportedSocialPlatforms, supportsFollowerCount,
  totalFollowers, validSocialHandle, type SocialAccount, type SocialAccountsResponse,
  type SocialCapabilities, type SocialPlatform,
} from '@/lib/social-accounts';
import { useSession } from '@/lib/session';

/**
 * P22 do design 6 — criar conta.
 *
 * O design 6 partiu o antigo «vendo / compro» em três contas de comprimento
 * diferente, e acrescentou quatro passos ao caminho do criador: redes, nicho,
 * público e dados. A sequência e as validações estão em `lib/onboarding.ts`;
 * aqui fica o ecrã.
 *
 * Duas coisas que este ecrã **não** faz, e diz que não faz:
 *
 * 1. Não inventa seguidores nem audiência. A contagem pública das redes é
 *    atualizada em segundo plano pelos conectores disponíveis. O público é
 *    escrito pela pessoa, começa a zero,
 *    e o servidor só o aceita com as três repartições a somar 100.
 * 2. Não vende o pacote Marca Plus. Mudaria a taxa de uma campanha, e isso
 *    exige pagamento a sério.
 */

type Draft = {
  kind: AccountKind | null;
  handle: string; name: string; bio: string;
  handles: Partial<Record<SocialPlatform, string>>; networksOwned: boolean;
  niches: string[]; audience: Audience;
  offer: number;
  payoutChoice: PayoutChoice; express: string; iban: string;
  legalName: string; documentType: 'BI' | 'PASSPORT'; documentNumber: string;
  notices: boolean;
  brandName: string; brandTaxId: string; brandSector: string;
};

const EMPTY: Draft = {
  kind: 'creator', handle: '', name: '', bio: '',
  handles: {}, networksOwned: false, niches: [], audience: emptyAudience(),
  offer: 0, payoutChoice: 'express', express: '', iban: '',
  legalName: '', documentType: 'BI', documentNumber: '', notices: true,
  brandName: '', brandTaxId: '', brandSector: '',
};

const OFFERS = [
  { title: 'Resposta em vídeo', priceMinor: '1800000', slaHours: 48 },
  { title: 'Mensagem de voz', priceMinor: '350000', slaHours: 24 },
  { title: 'Consultoria personalizada', priceMinor: '4500000', slaHours: 72 },
];
const RESERVED = ['api','admin','estudio','deals','wallet','entrar','criar-perfil','inicio','descobrir','conversas','meu','notificacoes','seguranca','marca','eventos','denunciar','nadm','pro'];
const CARD = 'rounded-[24px] border border-line bg-surface p-[15px]';
const NET_ICON: Record<SocialPlatform, IconName> = {
  instagram: 'instagram', tiktok: 'tiktok', facebook: 'facebook', youtube: 'youtube',
  x: 'x', linkedin: 'linkedin', twitch: 'twitch', threads: 'threads',
};
const OFFER_ICONS: IconName[] = ['video', 'chat', 'calendar'];
const NETWORK_ORDER: SocialPlatform[] = SOCIAL_NETWORKS.map(network => network.key);
export default function CriarPerfilPage() {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { userId, setUserId, refreshProfile, setMode } = useSession();
  const [registeredUserId, setRegisteredUserId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [hydrated, setHydrated] = useState(false);
  const [step, setStep] = useState<Step>('tipo');
  const [availability, setAvailability] = useState<'idle'|'checking'|'free'|'taken'|'error'>('idle');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [savedProfile, setSavedProfile] = useState(false);
  const [savedOffer, setSavedOffer] = useState(false);
  const [identitySent, setIdentitySent] = useState(false);
  const [next, setNext] = useState('/');
  const [reach, setReach] = useState<SocialAccount[] | null>(null);
  const [socialAvailable, setSocialAvailable] = useState<boolean | null>(null);
  const [supportedPlatforms, setSupportedPlatforms] = useState<SocialPlatform[]>([]);
  const [showMoreNetworks, setShowMoreNetworks] = useState(false);
  const [phonePurpose, setPhonePurpose] = useState<'networks' | 'finish' | null>(null);
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [phonePlatform, setPhonePlatform] = useState<SocialPlatform | null>(null);
  const [audienceSource, setAudienceSource] = useState<'instagram' | 'tiktok'>('instagram');
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoScale, setPhotoScale] = useState(1.18);
  const [photoPosition, setPhotoPosition] = useState({ x: 50, y: 50 });
  const [photoSource, setPhotoSource] = useState<'camera' | 'gallery'>('camera');
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const photoDrag = useRef<{ pointerId: number; clientX: number; clientY: number; x: number; y: number } | null>(null);
  const actorUserId = userId ?? registeredUserId;
  const key = 'nadm.onboarding.' + (actorUserId ?? 'new');

  const sequence = sequenceOf(draft.kind);
  const index = Math.max(0, sequence.indexOf(step));
  const stepNumber = progressStep(draft.kind, step);
  const total = flowTotal(draft.kind);
  const validHandle = /^[a-z][a-z0-9_]{2,29}$/.test(draft.handle) && !RESERVED.includes(draft.handle);
  /** Escolhida é a rede com o selo ligado; ligada já foi guardada no servidor. */
  const selectedNetworks = useMemo(() => SOCIAL_NETWORKS.filter(network => (draft.handles[network.key] ?? '').length > 0), [draft.handles]);
  const chosenNetworks = useMemo(() => selectedNetworks.filter(network => validSocialHandle(network.key, draft.handles[network.key] ?? '')), [selectedNetworks, draft.handles]);
  const linkedNetworks = useMemo(() => chosenNetworks.flatMap(network => {
    const expected = (draft.handles[network.key] ?? '').trim().replace(/^@/, '').toLowerCase();
    const account = reach?.find(item => item.platform === network.key && item.handle?.toLowerCase() === expected && item.status !== 'DISCONNECTED');
    return account ? [account] : [];
  }), [chosenNetworks, draft.handles, reach]);
  const countedNetworks = useMemo(() => linkedNetworks.filter(account => account.followers !== null), [linkedNetworks]);
  const pendingNetworks = useMemo(() => linkedNetworks.filter(account => account.status === 'PENDING'), [linkedNetworks]);
  /** As que já têm número. É o que o rodapé conta enquanto as outras chegam. */
  const readyNetworks = useMemo(() => linkedNetworks.filter(account => account.status === 'READY' && account.followers !== null), [linkedNetworks]);
  const networksLinked = chosenNetworks.length > 0 && linkedNetworks.length === chosenNetworks.length;
  const networkTotal = totalFollowers(countedNetworks);
  function patch(value: Partial<Draft>) { setDraft(current => ({ ...current, ...value })); }

  useEffect(() => {
    try {
      const value = localStorage.getItem(key);
      if (value) {
        const saved = JSON.parse(value) as Partial<Draft> & { creator?: boolean };
        // Um rascunho do design 4 guardava `creator`; passa a ser um `kind`.
        const kind = saved.kind ?? (saved.creator === true ? 'creator' : saved.creator === false ? 'fan' : 'creator');
        setDraft({ ...EMPTY, ...saved, kind, audience: { ...emptyAudience(), ...saved.audience } });
        setShowMoreNetworks(SOCIAL_NETWORKS.some(network => !network.primary && Boolean(saved.handles?.[network.key])));
      } else if (new URLSearchParams(window.location.search).get('role') === 'creator') patch({ kind: 'creator' });
      else if (new URLSearchParams(window.location.search).get('role') === 'brand') patch({ kind: 'brand' });
      else if (new URLSearchParams(window.location.search).get('role') === 'fan') patch({ kind: 'fan' });
    } catch { /* A corrupt optional draft never prevents onboarding. */ }
    setNext(safeNext(new URLSearchParams(window.location.search).get('next')));
    setHydrated(true);
  // Load once: setting a new user during saving must not erase the form.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (hydrated) try { localStorage.setItem(key, JSON.stringify(draft)); } catch { /* Keep the form in memory. */ }
  }, [draft, hydrated, key]);
  useEffect(() => () => {
    if (photoPreview?.startsWith('blob:')) URL.revokeObjectURL(photoPreview);
  }, [photoPreview]);
  useEffect(() => {
    if (!validHandle) { setAvailability('idle'); return; }
    let live = true;
    setAvailability('checking');
    const timer = setTimeout(() => {
      void api<PublicProfile>('/profiles/' + draft.handle).then(() => { if (live) setAvailability('taken'); }).catch(reason => {
        if (live) setAvailability(reason instanceof ApiError && reason.status === 404 ? 'free' : 'error');
      });
    }, 350);
    return () => { live = false; clearTimeout(timer); };
  }, [draft.handle, validHandle]);

  useEffect(() => {
    if (!actorUserId) return;
    let live = true;
    void api<SocialAccountsResponse>('/profiles/me/social-accounts', { actorUserId }).then(value => {
      if (live) {
        setSocialAvailable(value.available === true);
        setSupportedPlatforms(supportedSocialPlatforms(value));
        setReach(current => current?.length ? current : value.accounts);
      }
    }).catch(() => { if (live) setSocialAvailable(null); });
    return () => { live = false; };
  }, [actorUserId]);
  useEffect(() => {
    let live = true;
    void api<SocialCapabilities>('/social/capabilities').then(value => {
      if (live) {
        setSocialAvailable(value.available === true);
        setSupportedPlatforms(supportedSocialPlatforms(value));
      }
    }).catch(reason => {
      if (live) setSocialAvailable(reason instanceof ApiError && reason.status === 503 ? false : null);
    });
    return () => { live = false; };
  }, []);
  /** GET não avança a consulta: acompanhar usa POST poll, sem outro pedido pago. */
  useEffect(() => {
    if (!actorUserId || !reach?.some(account => account.status === 'PENDING')) return;
    let live = true;
    const timer = setTimeout(() => {
      void Promise.all(reach.filter(account => account.status === 'PENDING').map(account =>
        api<SocialAccount>(`/profiles/me/social-accounts/${account.platform}/poll`, { actorUserId, method: 'POST' }).catch(() => account)))
        .then(value => { if (live) setReach(current => (current ?? []).map(account => value.find(item => item.platform === account.platform) ?? account)); });
    }, 3_000);
    return () => { live = false; clearTimeout(timer); };
  }, [reach, actorUserId]);

  const audienceReady = audienceComplete(draft.audience) || audienceEmpty(draft.audience);
  const networkStep = step === 'redes' || step === 'marcaRedes';
  const networkCanContinue = chosenNetworks.length > 0 && chosenNetworks.length === selectedNetworks.length && draft.networksOwned && networksLinked;
  const canContinue =
    step === 'tipo' ? draft.kind !== null
    : step === 'link' ? validHandle && availability === 'free'
    : networkStep ? networkCanContinue
    : step === 'foto' ? photoPreview !== null
    : step === 'perfil' || step === 'nome' ? draft.name.trim().length >= 2
    : step === 'nicho' ? draft.niches.length > 0
    : step === 'publico' ? audienceReady
    : step === 'recebimento' ? validPayoutTarget(draft.payoutChoice, draft.express, draft.iban)
    : step === 'dados' ? draft.legalName.trim().length === 0 || draft.legalName.trim().length >= 3
    : step === 'marcaEmpresa' ? draft.brandName.trim().length >= 2 && TAX_ID_PATTERN.test(draft.brandTaxId) && draft.brandSector.length > 0
    : true;

  const networkContinueLabel = !selectedNetworks.length ? 'Escolhe pelo menos uma rede'
    : chosenNetworks.length < selectedNetworks.length ? 'Escreve o nome de cada conta'
    : !draft.networksOwned ? 'Confirma que as contas são tuas'
    : !networksLinked ? 'Liga as redes para continuar'
    : networkTotal !== null && pendingNetworks.length ? `Continuar com ${formatFollowers(networkTotal)} · a actualizar`
    : networkTotal !== null ? `Somar ${formatFollowers(networkTotal)} e continuar`
    : pendingNetworks.length ? 'Continuar · contagem em curso'
    : 'Continuar com as redes ligadas';
  const continueLabel =
    step === 'tipo' ? (draft.kind ? CONTINUE_LABEL[draft.kind] : 'Continuar')
    : networkStep ? networkContinueLabel
    : step === 'foto' ? 'Usar esta foto'
    : step === 'publico' && !audienceReady ? 'As percentagens têm de somar 100'
    : step === 'identidade' ? (canSubmitIdentity(draft) ? 'Enviar para verificação' : 'Fazer isto mais tarde')
    : index === sequence.length - 1 ? (draft.kind === 'brand' ? 'Abrir o painel da marca' : 'Criar a minha conta de teste')
    : 'Continuar';

  async function lookupNetworks(actor: string, platform?: SocialPlatform) {
    setSaving(true); setError('');
    try {
      const current = await api<SocialAccountsResponse>('/profiles/me/social-accounts', { actorUserId: actor });
      setSocialAvailable(current.available === true);
      setSupportedPlatforms(supportedSocialPlatforms(current));
      setReach(previous => previous?.length ? previous : current.accounts);
      const targets = platform ? chosenNetworks.filter(network => network.key === platform) : chosenNetworks;
      const results = await Promise.allSettled(targets.map(network => api<SocialAccount>(`/profiles/me/social-accounts/${network.key}/refresh`, {
        actorUserId: actor, method: 'POST', body: { handle: (draft.handles[network.key] ?? '').trim() },
      })));
      const successes = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
      setReach(previous => [...(previous ?? []).filter(account => !successes.some(value => value.platform === account.platform)), ...successes]);
      const failed = results.find(result => result.status === 'rejected');
      if (failed?.status === 'rejected') setError(failed.reason instanceof Error ? failed.reason.message : 'Não foi possível consultar uma das redes.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível consultar os seguidores.'); }
    finally { setSaving(false); }
  }

  async function startNetworkLookup(platform: SocialPlatform) {
    if (saving || !validSocialHandle(platform, draft.handles[platform] ?? '')) return;
    setSaving(true); setError('');
    try {
      // A capacidade decide se mostramos uma contagem; nunca impede guardar
      // uma ligação válida. O servidor pode acrescentar o conector mais tarde.
      const capability = await api<SocialCapabilities>('/social/capabilities').catch(() => ({ available: false, supportedPlatforms: [] }));
      setSocialAvailable(capability.available === true);
      setSupportedPlatforms(supportedSocialPlatforms(capability));
      if (!actorUserId) { setPhonePlatform(platform); setPhonePurpose('networks'); return; }
      await lookupNetworks(actorUserId, platform);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível ligar esta rede.');
    } finally { setSaving(false); }
  }

  async function finish(registeredActor?: string) {
    if (saving) return;
    if (!actorUserId && !registeredActor) { setPhonePurpose('finish'); return; }
    setSaving(true); setError('');
    const actor = registeredActor ?? actorUserId!;
    try {
      await api('/registration/account', { method: 'PATCH', actorUserId: actor, body: { displayName: draft.kind === 'brand' ? draft.brandName.trim() : draft.name.trim() } });
      if (draft.kind === 'brand') {
        writeBrandAccount({ name: draft.brandName.trim(), taxId: draft.brandTaxId, sector: draft.brandSector, reach: null });
        try { localStorage.removeItem(key); } catch { /* Nada por desfazer. */ }
        setMode('brand');
        setDone(true);
        return;
      }
      if (draft.kind === 'creator') {
        if (!savedProfile) {
          try { await api('/profiles', { method: 'POST', actorUserId: actor, body: { handle: draft.handle, displayName: draft.name.trim(), bio: draft.bio } }); }
          catch (reason) {
            if (!(reason instanceof ApiError && reason.status === 409)) throw reason;
            const own = await api<PublicProfile>('/profiles/me', { actorUserId: actor });
            if (own.handle !== draft.handle) throw reason;
          }
          setSavedProfile(true);
        }
        if (!savedOffer) {
          const existing = await api<PublicProfile>('/profiles/me', { actorUserId: actor });
          if (!existing.offers.length) await api('/offers', { method: 'POST', actorUserId: actor, body: { ...OFFERS[draft.offer], requiresBrief: true, revisionsIncluded: 1 } });
          setSavedOffer(true);
        }
        await api('/profiles/me', { method: 'PATCH', actorUserId: actor, body: { settings: {
          notifications: draft.notices,
          ...(draft.niches.length ? { niches: draft.niches, category: draft.niches[0] } : {}),
          ...(audienceComplete(draft.audience) ? { audience: draft.audience } : {}),
          ...(draft.payoutChoice === 'express' && draft.express ? { expressPhone: '+244' + draft.express } : {}),
        } } });
        if (canSubmitIdentity(draft) && !identitySent) {
          await api('/identity-verifications', { method: 'POST', actorUserId: actor, body: { documentType: draft.documentType, documentNumber: draft.documentNumber.trim(), fullName: draft.legalName.trim() } })
            .catch(() => { /* A verificação pode ser feita depois em /wallet/identidade. */ });
          setIdentitySent(true);
        }
      }
      try {
        localStorage.setItem('nadm.display-name', draft.name.trim());
        localStorage.setItem('nadm.notifications.' + actor, JSON.stringify(draft.notices));
        localStorage.removeItem(key); localStorage.removeItem('nadm.onboarding.new');
      } catch { /* API writes have already succeeded. */ }
      setMode(draft.kind === 'creator' ? 'creator' : 'buyer');
      refreshProfile(); setDone(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível guardar. Tenta novamente.');
    } finally { setSaving(false); }
  }

  if (done) return <Pronto kind={draft.kind} handle={draft.handle} brandName={draft.brandName} accounts={reach} onGo={() => router.push(draft.kind === 'brand' ? '/marca' : next !== '/' ? next : draft.kind === 'creator' ? '/estudio' : '/inicio')} />;

  const back = () => { if (index > 0) { setStep(sequence[index - 1]); setError(''); } else router.push('/entrar'); };
  const forward = () => {
    if ((step === 'redes' || (step === 'marcaRedes' && chosenNetworks.length)) && !actorUserId) { setPhonePlatform(null); setPhonePurpose('networks'); return; }
    if (index === sequence.length - 1) void finish(); else setStep(sequence[index + 1]);
  };
  const skip = () => { if (index < sequence.length - 1) { setStep(sequence[index + 1]); setError(''); } };
  const choosePhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('Escolhe uma imagem JPG, PNG ou WebP.'); return; }
    if (file.size > 12 * 1024 * 1024) { setError('A fotografia pode ter no máximo 12 MB.'); return; }
    setError(''); setPhotoScale(1.18); setPhotoPosition({ x: 50, y: 50 });
    if (typeof URL.createObjectURL === 'function') setPhotoPreview(URL.createObjectURL(file));
    else {
      const reader = new FileReader();
      reader.addEventListener('load', () => setPhotoPreview(typeof reader.result === 'string' ? reader.result : null), { once: true });
      reader.readAsDataURL(file);
    }
  };
  const startPhotoDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!photoPreview) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    photoDrag.current = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, ...photoPosition };
  };
  const movePhoto = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = photoDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const x = Math.max(0, Math.min(100, drag.x + (event.clientX - drag.clientX) / 2));
    const y = Math.max(0, Math.min(100, drag.y + (event.clientY - drag.clientY) / 2));
    setPhotoPosition({ x, y });
  };
  const stopPhotoDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (photoDrag.current?.pointerId === event.pointerId) photoDrag.current = null;
  };
  const build = draft.kind === 'creator' && step !== 'tipo' ? <ProfileBuild
    name={sequence.indexOf(step) >= sequence.indexOf('perfil') ? draft.name.trim() : ''}
    handle={stepNumber >= 3 ? draft.handle : ''}
    photoUrl={photoPreview}
    offer={stepNumber >= 7 ? `${OFFERS[draft.offer].title} · ${formatMoney({ amount: OFFERS[draft.offer].priceMinor, currency: 'AOA' })}` : null}
    receiving={stepNumber >= 8 && validPayoutTarget(draft.payoutChoice, draft.express, draft.iban) ? draft.payoutChoice === 'express' ? 'Express indicado' : 'IBAN indicado' : null}
    active={step === 'link' ? 'link' : step === 'foto' ? 'photo' : step === 'perfil' ? 'name' : step === 'oferta' ? 'offer' : step === 'recebimento' ? 'receiving' : null}
  /> : null;

  return <Screen brand={draft.kind === 'brand'} header={<>
    <div className="flex items-center gap-3">
      <button className="p22-header-button" aria-label="Voltar" disabled={saving} onClick={back}><Icon name="back" className="size-4" /></button>
      <div className="flex-1"><h1 className="text-[14px] font-[900]">{flowName(draft.kind)}</h1><p className="algarismos text-[11.5px] font-bold text-dim">Passo {stepNumber} de {total}</p></div>
      {step === 'foto' || step === 'perfil' || step === 'avisos' ? <button className="p22-skip" onClick={skip}>Saltar</button> : null}
      <button className="p22-header-button" aria-label={theme === 'dark' ? 'Activar tema claro' : 'Activar tema escuro'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}><Icon name={theme === 'dark' ? 'sun' : 'moon'} className="size-4" /></button>
    </div>
    <OnboardingProgress step={stepNumber} total={total} />
  </>} contentClassName="onboarding-content !px-[18px] !pt-2" footer={<>
    <Botao bloco disabled={!canContinue || saving} onClick={forward}>{saving ? 'A guardar…' : continueLabel}</Botao>
    <p className="mt-2 text-center text-[11px] font-bold text-dim">{networkStep && chosenNetworks.length
      ? `${readyNetworks.length} de ${chosenNetworks.length} ${chosenNetworks.length === 1 ? 'conta encontrada' : 'contas encontradas'}`
      : RODAPE[step] ?? 'Podes guardar e continuar depois.'}</p>
  </>}>
    {/* A coluna esquerda do quadro `criar` do v8: a prévia do que se está a
        montar e a lista de passos. Abaixo de 1024px não existe — ali o passo
        actual ocupa o ecrã todo, como o telemóvel o desenha. */}
    <aside className="p22-desktop-rail" aria-label="O teu registo">
      {build ?? <div className="p22-rail-intro"><h2>Uma casa, três portas</h2><p>Criador, fã ou marca. Começas por uma e acrescentas as outras nas definições.</p></div>}
      <OnboardingSteps steps={sequence} current={step} />
    </aside>
    <div key={step} className="p22-step">
    {error ? <p role="alert" className="my-3 rounded-[18px] border border-danger p-3 text-sm text-danger">{error}</p> : null}
    {step === 'tipo' ? <>
      <Titulo>O que vens fazer à NaDM?</Titulo>
      <Sub>Isto muda o que montamos a seguir. Nada aqui é definitivo.</Sub>
      <div className="p22-account-list">{ACCOUNT_KINDS.map(option => {
        const on = draft.kind === option.kind;
        return <button key={option.kind} aria-pressed={on} onClick={() => patch({ kind: option.kind })} className={`p22-account ${on ? 'is-selected' : ''}`}>
          {on ? <Flor className="p22-account-flower" fill="var(--color-lime-ink)" /> : null}
          <span className="p22-account-top"><span className="p22-account-icon"><AccountChoiceIcon kind={option.kind} /></span>
            <span className="min-w-0 flex-1"><span className="p22-account-label">{option.account}</span><span className="p22-account-title">{option.title}</span></span>
            <span className="p22-account-radio" /></span>
          <span className="p22-account-note">{option.note}</span>
          {on ? <span className="p22-account-benefits">
            {option.points.map(point => <span key={point} className="p22-account-benefit"><Icon name="check" className="size-[13px]" />{point}</span>)}
            <span className="p22-account-pills"><span>{option.steps}</span><span>{option.price}</span></span>
          </span> : null}
        </button>;
      })}</div>
      <Nota>Uma pessoa pode ter as três. Começas por uma e acrescentas as outras nas definições.</Nota>
    </> : null}

    {step === 'link' ? <>
      <Titulo>Escolhe o teu link</Titulo>
      <Sub>É o endereço que vais pôr na bio. Letras, números e sublinhado.</Sub>
      {build}
      <label className="mt-5 block"><span className="sr-only">Nome do perfil</span><span className={`p22-field min-h-[56px] rounded-[20px] ${availability === 'taken' ? 'is-error' : ''}`}><span className="p22-field-prefix">nadm.ao/</span><input aria-label="Nome do perfil" value={draft.handle} onChange={event => patch({ handle: event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0,30) })} placeholder="oteunome" autoComplete="username" /></span></label>
      <p role="status" className={`p22-status ${availability === 'taken' || (draft.handle && !validHandle) ? '!text-danger' : ''}`}><span className="p22-status-dot" />{!draft.handle ? 'Entre 3 e 30 caracteres, a começar por uma letra.' : !validHandle ? 'Este endereço é inválido ou está reservado.' : availability === 'checking' ? 'A verificar disponibilidade…' : availability === 'free' ? 'Disponível: nadm.ao/' + draft.handle : availability === 'taken' ? 'Este nome já está ocupado. Experimenta acrescentar a tua área.' : 'Não conseguimos verificar a ligação. Tenta de novo.'}</p>
      <div className="p22-link-preview"><Flor className="size-[26px] shrink-0" fill="var(--color-lime-text)" /><div className="min-w-0"><span className="p22-caption">É este o link da tua bio</span><p className="mt-0.5 text-[14.5px] font-[1000] tracking-[-.02em] break-all">nadm.ao/{draft.handle || '…'}</p></div></div>
    </> : null}

    {step === 'redes' || step === 'marcaRedes' ? <>
      <Titulo>{step === 'redes' ? 'As tuas redes' : 'As redes da marca'}</Titulo>
      <Sub>{step === 'redes' ? 'Escreve o nome exacto do perfil. Lemos os dados públicos e somamos o teu alcance.' : 'O alcance da marca aparece nas propostas. Criadores aceitam mais depressa quem sabem quem é.'}</Sub>
      {build}
      <div className="mt-4"><Rotulo>Onde tens público</Rotulo></div>
      <div className="p22-networks">{SOCIAL_NETWORKS.map(network => {
        const on = (draft.handles[network.key] ?? '').length > 0;
        return <button key={network.key} aria-pressed={on} onClick={() => patch({ handles: { ...draft.handles, [network.key]: on ? '' : '@' }, networksOwned: false })} className={`p22-network-choice ${on ? 'is-selected' : ''}`}><Icon name={NET_ICON[network.key]} className="size-[18px]" /><span>{network.label}</span>{on ? <span className="p22-choice-check"><Icon name="check" className="size-[10px]" /></span> : null}</button>;
      })}</div>
      <div className="p22-network-list">{selectedNetworks.map(network => {
        const account = reach?.find(item => item.platform === network.key && item.handle?.toLowerCase() === (draft.handles[network.key] ?? '').trim().replace(/^@/, '').toLowerCase());
        const valid = validSocialHandle(network.key, draft.handles[network.key] ?? '');
        return <div key={network.key} className={`p22-network-card ${account?.status === 'READY' ? 'is-ready' : ''}`}>
          <div className="p22-network-row">
            <span className="p22-network-cap"><Icon name={NET_ICON[network.key]} className="size-4" /></span>
            <label className="p22-field p22-network-input"><span className="sr-only">{network.label} · nome de utilizador</span><span className="p22-field-prefix">{network.prefix}</span><input value={(draft.handles[network.key] ?? '').replace(/^@/, '')} maxLength={network.maxLength - 1} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder={network.placeholder} onChange={event => patch({ handles: { ...draft.handles, [network.key]: event.target.value || '@' }, networksOwned: false })} /></label>
            <button className={`p22-network-search ${account?.status === 'READY' ? 'is-change' : ''}`} disabled={saving || (!valid && account?.status !== 'READY') || socialAvailable === false} onClick={() => account?.status === 'READY' ? patch({ handles: { ...draft.handles, [network.key]: '@' }, networksOwned: false }) : void startNetworkLookup(network.key)}>{saving ? '…' : account?.status === 'READY' ? 'Trocar' : 'Procurar'}</button>
          </div>
          {account?.status === 'PENDING' ? <div className="p22-network-result" role="status"><span className="p22-skeleton size-10 shrink-0" /><span className="flex min-w-0 flex-1 flex-col gap-1.5"><span className="p22-skeleton h-[11px] w-[62%]" /><span className="p22-skeleton h-[9px] w-[38%]" /></span><span className="text-[10.5px] font-extrabold text-dim">a consultar em segundo plano…</span></div> : null}
          {account?.status === 'READY' && account.followers !== null ? <div className="p22-network-result" role="status"><span className="p22-network-avatar" aria-hidden="true"><Icon name={NET_ICON[network.key]} className="size-[17px]" /></span><div className="min-w-0 flex-1"><p className="flex items-center gap-1 truncate text-[13.5px] font-[1000]"><span className="truncate">@{account.handle}</span><Flor className="p22-network-verified" fill="var(--color-lime-text)" /></p><p className="mt-0.5 text-[10.5px] font-bold text-dim">contagem pública · {network.label}</p></div><div className="shrink-0 text-right"><p className="p22-network-count">{formatFollowers(account.followers)}</p><p className="p22-network-count-label">seguidores</p></div></div> : null}
          {account?.status === 'FAILED' ? <p role="status" className="mt-3 border-t border-line pt-3 text-[11px] font-extrabold text-danger">{socialErrorMessage(account.errorCode)}</p> : null}
          {/*
            Ligar a rede e ter quem a conte são coisas diferentes. Sem
            fornecedor, a ligação fica guardada e o número não aparece — em vez
            de prometer uma contagem que ninguém sabe ler.
          */}
          {supportedPlatforms.length && !supportsFollowerCount(network.key, supportedPlatforms)
            ? <p className="p22-network-note">Guardamos a ligação, mas ainda não há quem leia {network.metric} desta rede. O alcance soma só as redes que dão número.</p>
            : null}
        </div>;
      })}</div>
      <NetworkTotal accounts={reach ?? []} chosen={chosenNetworks.map(item => ({ platform: item.key, handle: draft.handles[item.key] ?? '' }))} />
      <button onClick={() => patch({ networksOwned: !draft.networksOwned })} aria-pressed={draft.networksOwned} className="p22-network-confirm">
        <span className={`mt-px flex size-5 shrink-0 items-center justify-center rounded-[7px] ${draft.networksOwned ? 'bg-lime text-lime-ink' : 'border-2 border-line'}`}>{draft.networksOwned ? <Icon name="check" className="size-3" /> : null}</span>
        <span className="text-[12px] font-bold leading-[1.45] text-dim">Confirmo que estas contas são minhas. A NaDM lê só o nome e os seguidores públicos, e actualiza o total sempre que pedires.</span>
      </button>
      {socialAvailable === false && <p role="status" className="mt-3 text-[11.5px] font-bold text-amber">A consulta social ainda não tem um fornecedor configurado. Podes continuar sem contagem; não mostramos números inventados.</p>}
    </> : null}

    {step === 'foto' ? <>
      <Titulo>A tua foto</Titulo>
      <Sub>Enquadra a cara no círculo. É a primeira coisa que o fã e a marca vêem.</Sub>
      {build}
      <div className="p22-photo-editor">
        <div className="p22-photo-stage">
          <Flor className="p22-photo-halo" fill="var(--color-lime)" />
          <div className={`p22-photo-crop ${photoPreview ? 'has-photo' : ''}`} onPointerDown={startPhotoDrag} onPointerMove={movePhoto} onPointerUp={stopPhotoDrag} onPointerCancel={stopPhotoDrag}>
            {photoPreview ? <img src={photoPreview} alt="Prévia da fotografia de perfil" draggable={false} style={{ objectPosition: `${photoPosition.x}% ${photoPosition.y}%`, transform: `scale(${photoScale})` }} /> : <span className="sr-only">Prévia decorativa até escolheres uma fotografia</span>}
          </div>
        </div>
        <label className="p22-photo-zoom"><Icon name="close" className="size-[15px]" /><span className="sr-only">Aproximação da fotografia</span><input aria-label="Aproximação da fotografia" type="range" min="1" max="2" step="0.01" value={photoScale} disabled={!photoPreview} onChange={event => setPhotoScale(Number(event.target.value))} /><Icon name="plus" className="size-[15px]" /></label>
        <p className="p22-photo-help">Arrasta para enquadrar · aproxima com a barra</p>
        <div className="p22-photo-actions">
          <button className={`p22-photo-source ${photoSource === 'camera' ? 'is-selected' : ''}`} onClick={() => { setPhotoSource('camera'); cameraInput.current?.click(); }}><Icon name="camera" className="size-[17px]" />Câmara</button>
          <button className={`p22-photo-source ${photoSource === 'gallery' ? 'is-selected' : ''}`} onClick={() => { setPhotoSource('gallery'); galleryInput.current?.click(); }}><Icon name="gallery" className="size-[17px]" />Galeria</button>
        </div>
        <input ref={cameraInput} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" capture="user" aria-label="Tirar fotografia com a câmara" onChange={choosePhoto} />
        <input ref={galleryInput} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Escolher fotografia da galeria" onChange={choosePhoto} />
        <OnboardingNote icon="user">Cara visível e sem texto por cima. Perfis com cara recebem mais pedidos.</OnboardingNote>
      </div>
    </> : null}

    {step === 'perfil' || step === 'nome' ? <>
      <Titulo>{step === 'perfil' ? 'Como te apresentas' : 'Falta só o teu nome'}</Titulo>
      <Sub>{step === 'perfil' ? 'Uma frase clara vale mais que dez etiquetas.' : 'Quem só acompanha não precisa de perfil público nem de documento.'}</Sub>
      {step === 'perfil' ? build : <FanOrigin next={next} />}
      <label className="mt-[18px] block"><span className="p22-caption">{step === 'nome' ? 'Como te chamas' : 'Nome'}</span><span className="p22-field mt-[7px]"><input aria-label="Nome" value={draft.name} onChange={event => patch({ name: event.target.value.slice(0,80) })} autoComplete="name" placeholder="O teu nome" /></span></label>
      {step === 'perfil' ? <label className="mt-4 block"><span className="p22-caption">Bio</span><textarea className="p22-textarea mt-[7px]" value={draft.bio} onChange={event => patch({ bio: event.target.value.slice(0,500) })} rows={3} placeholder="Diz o que fazes e quando respondes" /><span className="mt-1.5 flex justify-between text-[11px] font-bold text-dim"><span>Diz o que fazes e quando respondes</span><span className="algarismos">{draft.bio.length} / 500</span></span></label> : <><p className="mt-2 text-[11px] font-bold text-dim">É o nome que aparece nos teus pedidos. Nada mais fica público.</p><div className="mt-[18px] space-y-2">{['Vês só quem segues no teu início', 'Podes reagir e conversar com os criadores', 'Não precisas de perfil público nem documento'].map(note => <p key={note} className="flex items-start gap-2.5 text-[12.5px] font-bold"><Icon name="check" className="mt-0.5 size-[15px] text-lime-text" />{note}</p>)}</div></>}
    </> : null}

    {step === 'nicho' ? <Catalogo titulo="Sobre o que crias" sub="Procura o teu nicho. Se não estiver na lista, escreve-o como o dizes." preview={build} catalogo={NICHES} max={MAX_NICHES} chosen={draft.niches} onChange={niches => patch({ niches })} nota={`Até ${MAX_NICHES}. É o que usamos para te mostrar a quem procura.`} /> : null}

    {step === 'publico' ? <>
      <Titulo>O teu público</Titulo>
      <Sub>Quem te vê, que idade tem e onde vive. É o que as marcas procuram primeiro.</Sub>
      {build}
      <div className="mt-[18px] rounded-[22px] border border-line bg-wash p-[13px]">
        <span className="p22-caption">Tirei estes números de</span>
        <div className="mt-2 flex gap-1.5">{(['instagram','tiktok'] as const).map(source => <button key={source} onClick={() => setAudienceSource(source)} aria-pressed={audienceSource === source} className={`p22-segment-button inline-flex items-center justify-center gap-1.5 !h-[38px] rounded-full border ${audienceSource === source ? 'is-selected border-transparent' : 'border-line bg-transparent'}`}><Icon name={source} className="size-[15px]" />{source === 'instagram' ? 'Instagram' : 'TikTok'}</button>)}</div>
        <p className="mt-2 text-[11px] font-bold leading-[1.45] text-dim">{audienceSource === 'instagram' ? 'No Instagram: Painel profissional → Estatísticas → Público total.' : 'No TikTok: Ferramentas de criador → Estatísticas → Seguidores.'} Copia os números que lá aparecem; são declarados por ti, não medidos pela NaDM.</p>
      </div>
      {(['gender', 'age', 'place'] as AudienceGroup[]).map(group => <Reparticao key={group} group={group} audience={draft.audience} onChange={audience => patch({ audience })} />)}
      <Nota>Podes deixar tudo a zero e preencher depois no editor do perfil. O que não somar 100 não é guardado — meia repartição diria à marca uma coisa que não é verdade.</Nota>
    </> : null}

    {step === 'oferta' ? <>
      <Titulo>A tua primeira oferta</Titulo>
      <Sub>Sem uma oferta ninguém consegue encomendar. Começa pela mais fácil de entregar.</Sub>
      {build}
      <div className="mt-5 space-y-2">{OFFERS.map((offer, i) => <button key={offer.title} onClick={() => patch({ offer: i })} aria-pressed={draft.offer === i} className={`p22-offer ${draft.offer === i ? 'is-selected' : ''}`}><span className="p22-offer-cap"><Icon name={OFFER_ICONS[i]} className="size-[17px]" /></span><span className="min-w-0 flex-1"><span className="block text-[14px] font-[900]">{offer.title}</span><span className="mt-0.5 block text-[11.5px] font-bold text-dim">{offer.slaHours}h · 1 alteração incluída</span></span><span className="shrink-0 text-right"><span className="algarismos block text-[14.5px] font-[1000]">{formatMoney({ amount: offer.priceMinor, currency: 'AOA' })}</span><span className="p22-offer-radio" /></span></button>)}</div>
      <div className="mt-[14px] grid grid-cols-2 gap-2"><div><span className="p22-caption">Preço</span><p className="p22-field mt-1.5 algarismos font-[1000]">{formatMoney({ amount: OFFERS[draft.offer].priceMinor, currency: 'AOA' })}</p></div><div><span className="p22-caption">Respondo em</span><p className="p22-field mt-1.5 algarismos font-[1000]">{OFFERS[draft.offer].slaHours} horas</p></div></div>
      <Nota>O fã paga {formatMoney({ amount: (BigInt(OFFERS[draft.offer].priceMinor) * 105n / 100n).toString(), currency: 'AOA' })} e tu recebes {formatMoney({ amount: (BigInt(OFFERS[draft.offer].priceMinor) * 95n / 100n).toString(), currency: 'AOA' })}. São 5% de taxa de cada lado. Os valores finais aparecem no pedido antes de pagar.</Nota>
      <div className="p22-offer-ticket"><div className="min-w-0"><p className="text-[14px] font-[900]">{OFFERS[draft.offer].title}</p><p className="mt-0.5 text-[11px] font-bold text-dim">respondes em {OFFERS[draft.offer].slaHours}h</p></div><p className="algarismos shrink-0 text-[15px] font-[1000]">{formatMoney({ amount: OFFERS[draft.offer].priceMinor, currency: 'AOA' })}</p></div><p className="mt-2 text-center text-[10.5px] font-extrabold uppercase tracking-[.06em] text-dim">É assim que aparece na tua DM</p>
    </> : null}

    {step === 'recebimento' ? <>
      <Titulo>Onde queres receber</Titulo>
      <Sub>O dinheiro dos teus trabalhos sai da NaDM para este destino, depois da aprovação.</Sub>
      {build}
      <div className="p22-segment mt-5">{([['express', 'MULTICAIXA Express'], ['iban', 'Conta bancária (IBAN)']] as const).map(([value, label]) => <button key={value} aria-pressed={draft.payoutChoice === value} onClick={() => patch({ payoutChoice: value })} className={`p22-segment-button ${draft.payoutChoice === value ? 'is-selected' : ''}`}>{label}</button>)}</div>
      {draft.payoutChoice === 'express'
        ? <div className="mt-4"><span className="p22-caption">Número Express</span><div className="mt-[7px] flex gap-2"><span className="p22-field !w-auto !min-h-[56px] algarismos font-[1000]">+244</span><label className="p22-field min-h-[56px]"><span className="sr-only">Número Express</span><input aria-label="Número Express" value={draft.express} onChange={event => patch({ express: event.target.value.replace(/\D/g, '').slice(0,9) })} inputMode="tel" type="tel" placeholder="923 000 000" className="algarismos" /></label></div><p className={`p22-status ${draft.express && !validPayoutTarget('express', draft.express, '') ? '!text-danger' : ''}`}><span className="p22-status-dot" />{validPayoutTarget('express', draft.express, '') ? 'Número com formato válido · ainda não confirmado pela MULTICAIXA' : 'Introduz os nove dígitos do teu Express'}</p></div>
        : <label className="mt-4 block"><span className="p22-caption">IBAN da tua conta</span><span className="p22-field mt-[7px] min-h-[56px]"><input aria-label="IBAN" className="algarismos" value={draft.iban} onChange={event => patch({ iban: event.target.value.toUpperCase().slice(0,34) })} autoComplete="off" spellCheck={false} placeholder="AO06 0000 0000 0000 0000 0000 0" /></span><span className="mt-1.5 block text-[11px] font-bold text-dim">{draft.iban && !validPayoutTarget('iban', '', draft.iban) ? 'Um IBAN angolano tem AO e 23 dígitos.' : 'Formato validado localmente; não confirma banco nem titularidade.'}</span></label>}
      <div className="mt-[18px]"><span className="p22-caption">Nome de quem recebe</span><p className="p22-field mt-[7px] font-[900]">{draft.legalName.trim() || 'Preenches no próximo passo'}</p><p className="mt-1.5 text-[11px] font-bold text-dim">Tem de corresponder ao documento de identidade; a NaDM ainda não confirma a titularidade bancária.</p></div>
      <div className="p22-private-group mt-[18px]"><span className="p22-caption">Como o dinheiro chega até ti</span><ol className="mt-3 space-y-[11px]">{['O fã paga e o valor fica retido na NaDM.', 'Entregas o trabalho e o cliente aprova, ou é aprovado automaticamente no prazo.', 'O valor entra na tua carteira; levantas para o destino confirmado.'].map((item, index) => <li key={item} className="flex items-start gap-[11px]"><span className="flex size-[26px] shrink-0 items-center justify-center rounded-[9px] bg-surface2 text-[12px] font-[1000] text-lime-text">{index + 1}</span><span className="text-[12.5px] font-bold leading-[1.45]">{item}</span></li>)}</ol></div>
      <Nota>O levantamento real fica disponível depois de a identidade estar verificada. Podes mudar o destino na carteira.</Nota>
    </> : null}

    {step === 'dados' ? <>
      <Titulo>Os teus dados</Titulo>
      <Sub>Iguais aos do documento de identidade. É o que nos deixa pagar-te.</Sub>
      {build}
      <div className="p22-private-group mt-[18px]"><div className="p22-private-heading"><span><Icon name="user" className="size-[14px]" /></span><span className="min-w-0 flex-1 text-[13px] font-[1000]">Como no documento</span><span className="rounded-full border border-line px-2.5 py-1 text-[10px] font-[900] text-dim">privado</span></div>
        <div className="p22-segment mb-3">{([['BI', 'Bilhete de identidade'], ['PASSPORT', 'Passaporte']] as const).map(([value, label]) => <button key={value} aria-pressed={draft.documentType === value} onClick={() => patch({ documentType: value })} className={`p22-segment-button ${draft.documentType === value ? 'is-selected' : ''}`}>{label}</button>)}</div>
        <label className="block"><span className="p22-caption">Nome completo</span><span className="p22-field mt-[5px]"><input value={draft.legalName} onChange={event => patch({ legalName: event.target.value.slice(0,160) })} autoComplete="name" placeholder="Como está no documento" /></span></label>
        <label className="mt-3 block"><span className="p22-caption">Número do documento</span><span className="p22-field mt-[5px]"><input className="algarismos" value={draft.documentNumber} onChange={event => patch({ documentNumber: event.target.value.slice(0,40) })} autoComplete="off" spellCheck={false} placeholder="000000000AA000" /></span></label>
      </div>
      <OnboardingNote icon="lock">Nada disto é público e nada disto aparece em respostas da API. Morada, nascimento e nacionalidade não têm armazenamento seguro aqui, por isso não os pedimos. <strong className="font-[1000] text-ink">Nesta demonstração, não uses um documento real.</strong></OnboardingNote>
    </> : null}

    {step === 'identidade' ? <>
      <Titulo>Confirmar que és tu</Titulo>
      <Sub>Uma pessoa da NaDM revê os dados. As fotografias ainda não podem ser enviadas nesta versão.</Sub>
      {build}
      <div className="p22-doc-grid">{(['Frente do documento','Verso do documento','Selfie com o documento'] as const).map(label => <div key={label} className="p22-doc-card"><div className="p22-doc-frame"><Icon name="camera" className="size-[26px]" /></div><div className="mt-2 flex items-center justify-between gap-1.5"><p className="text-[12.5px] font-[1000]">{label}</p><span className="shrink-0 rounded-full border border-line px-2 py-1 text-[10px] font-[900] text-dim">por enviar</span></div><p className="mt-1 text-[10.5px] font-bold text-dim">Carregamento indisponível</p></div>)}</div>
      <div className="p22-private-group mt-3">
        {canSubmitIdentity(draft)
          ? <><div className="flex items-center gap-2.5"><span className="flex size-10 items-center justify-center rounded-[14px] bg-surface2 text-lime-text"><Icon name="shield" className="size-[19px]" /></span><div><p className="text-[14px] font-[1000]">Pronto a enviar</p><p className="mt-0.5 text-[11.5px] font-bold text-dim">{draft.documentType === 'BI' ? 'Bilhete de identidade' : 'Passaporte'} · {draft.legalName.trim()}</p></div></div>
            <p className="mt-3 text-[12px] font-bold leading-relaxed text-dim">Envia-se o nome e o número que escreveste no passo anterior.</p></>
          : <><div className="flex items-center gap-2.5"><span className="flex size-10 items-center justify-center rounded-[14px] bg-surface2 text-dim"><Icon name="shield" className="size-[19px]" /></span><div><p className="text-[14px] font-[1000]">Ainda não verificada</p><p className="mt-0.5 text-[11.5px] font-bold text-dim">Sem dados de identidade preenchidos</p></div></div>
            <p className="mt-3 text-[12px] font-bold leading-relaxed text-dim">Podes continuar e verificar mais tarde na carteira. Até lá, recebes pedidos e o dinheiro fica retido — só o levantamento espera.</p></>}
      </div>
      <OnboardingNote icon="lock">As fotografias do documento — frente, verso e selfie — fazem parte do design mas ainda não têm serviço que as receba. Não pedimos ficheiros que não conseguimos guardar em segurança.</OnboardingNote>
    </> : null}

    {step === 'avisos' ? <>
      <Titulo>Avisos que te fazem ganhar dinheiro</Titulo>
      <Sub>Um pedido tem prazo. Se não souberes que entrou, perde-se sozinho.</Sub>
      {build}
      <div className="mt-5 space-y-2">{([
        { title: 'Avisos na aplicação', note: 'Pedidos, entregas e respostas · podes mudar nas definições', icon: 'bell' as const, available: true },
        { title: 'SMS para pedidos', note: 'Ainda não disponível para estes avisos', icon: 'phone' as const, available: false },
        { title: 'Email e push', note: 'Ainda não disponíveis para estes avisos', icon: 'inbox' as const, available: false },
      ]).map(notice => <div className="p22-notice-row" key={notice.title}><span className="p22-notice-cap"><Icon name={notice.icon} className="size-[17px]" /></span><div className="min-w-0 flex-1"><p className="text-[13.5px] font-[900]">{notice.title}</p><p className="mt-0.5 text-[11.5px] font-bold leading-[1.4] text-dim">{notice.note}</p></div><button role="switch" aria-label={notice.title} aria-checked={notice.available && draft.notices} disabled={!notice.available} onClick={() => patch({ notices: !draft.notices })} className="p22-switch"><span /></button></div>)}</div>
      <OnboardingNote icon="bell" warning>Sem avisos de pedidos novos podes perder pedidos com prazo. SMS, email e push ainda não são enviados nesta demonstração.</OnboardingNote>
    </> : null}

    {step === 'marcaEmpresa' ? <>
      <Titulo>A tua marca</Titulo>
      <Sub>É isto que os criadores vêem quando recebem uma proposta tua.</Sub>
      <div className="p22-brand-preview"><span className="p22-brand-mono">{brandInitials(draft.brandName) || '⋯'}</span><div className="min-w-0"><p className="truncate text-[16px] font-[1000]">{draft.brandName || 'Nome da tua marca'}</p><p className="mt-0.5 text-[11px] font-bold text-dim">O monograma sai das iniciais; logótipo ainda indisponível.</p></div></div>
      <label className="mt-4 block"><span className="p22-caption">Nome comercial</span><span className="p22-field mt-[7px]"><input value={draft.brandName} onChange={event => patch({ brandName: event.target.value.slice(0,80) })} placeholder="Óptica Kilamba" /></span></label>
      <label className="mt-4 block"><span className="p22-caption">NIF</span><span className="p22-field mt-[7px]"><input className="algarismos" value={draft.brandTaxId} onChange={event => patch({ brandTaxId: event.target.value.replace(/\D/g, '').slice(0,10) })} inputMode="numeric" placeholder="5000000000" /></span><span className="mt-1 block text-[11px] font-bold text-dim">{draft.brandTaxId && !TAX_ID_PATTERN.test(draft.brandTaxId) ? 'O NIF de empresa tem dez dígitos.' : 'Formato local apenas · não confirma NIF nem emite factura'}</span></label>
      <div className="mt-4"><Catalogo titulo="Sector" sub="" catalogo={SECTORS} compact max={1} chosen={draft.brandSector ? [draft.brandSector] : []} onChange={sectors => patch({ brandSector: sectors[0] ?? '' })} nota="Escolhe a área da tua marca para organizar propostas." /></div>
      <Nota>A conta de marca vive neste navegador: agrupa e apresenta os pedidos da tua conta. Não cria uma empresa na NaDM nem emite facturas.</Nota>
    </> : null}

    {phonePurpose && <AppSheet title="Confirma o teu número" onClose={() => { if (!phoneBusy) { setPhonePurpose(null); setPhonePlatform(null); } }}><PhoneRegistration onBusyChange={setPhoneBusy} displayName={draft.name.trim() || draft.brandName.trim() || draft.handle || 'Nova conta'} role={draft.kind === 'creator' ? 'CREATOR' : 'BUYER'} onComplete={account => {
      setRegisteredUserId(account.userId); setUserId(account.userId); setPhonePurpose(null);
      if (phonePurpose === 'finish') void finish(account.userId);
      else void lookupNetworks(account.userId, phonePlatform ?? undefined);
      setPhonePlatform(null);
    }} /></AppSheet>}
    {step === 'marcaPacote' ? <>
      <Titulo>O teu pacote de marca</Titulo>
      <Sub>As duas opções têm as ferramentas que só existem em contas de marca.</Sub>
      <div className="mt-5 space-y-2.5">
        <div className="p22-plan is-selected">
          <Flor className="pointer-events-none absolute -top-8 -right-7 size-[110px] opacity-[.16]" fill="var(--color-lime-ink)" />
          <div className="relative"><span className="inline-flex rounded-full bg-lime-ink/10 px-2.5 py-1 text-[10px] font-[1000]">Incluído</span>
            <p className="mt-1.5 text-[18px] font-[1000]">Marca</p>
            <p className="algarismos text-[26px] font-[1000] tracking-[-.04em]">0 Kz</p>
            <p className="text-[11.5px] font-extrabold opacity-80">pagas 5% por campanha, como qualquer comprador</p>
            <ul className="mt-2.5 space-y-1 border-t border-lime-ink/15 pt-2.5 text-[12px] font-extrabold">{['Propostas a vários criadores', 'Campanhas agrupadas por aprovação', 'Alcance e taxa de resposta de cada criador'].map(item => <li key={item} className="flex items-center gap-2"><Icon name="check" className="size-3.5" />{item}</li>)}</ul>
          </div>
        </div>
        <div className="p22-plan is-unavailable">
          <span className="inline-flex rounded-full bg-surface2 px-2.5 py-1 text-[10px] font-[1000] text-dim">Ainda não disponível</span>
          <p className="mt-1.5 text-[18px] font-[1000]">Marca Plus</p>
          <p className="algarismos text-[26px] font-[1000] tracking-[-.04em]">45 000 Kz</p>
          <p className="text-[11.5px] font-extrabold text-dim">por mês · taxa baixa para 3%</p>
          <ul className="mt-2.5 space-y-1 border-t border-line pt-2.5 text-[12px] font-extrabold text-dim">{['Tudo o que a Marca tem', 'Equipa com papéis', 'Factura mensal com NIF'].map(item => <li key={item} className="flex items-center gap-2"><Icon name="plus" className="size-3.5" />{item}</li>)}</ul>
          <p className="mt-3 text-[11px] font-bold leading-[1.45] text-dim">Baixar a taxa de 5% para 3% é mudar o que se cobra numa campanha. Isso precisa de subscrição paga e de uma decisão de preço — não se liga num ecrã.</p>
        </div>
      </div>
    </> : null}
    </div>
  </Screen>;
}

function canSubmitIdentity(draft: Draft) {
  return draft.legalName.trim().length >= 3 && draft.documentNumber.trim().length >= 4;
}

const RODAPE: Partial<Record<Step, string>> = {
  tipo: 'Podes vender e comprar com a mesma conta',
  link: 'Podes mudar uma vez nos primeiros 30 dias',
  redes: 'Obrigatório · pelo menos uma rede',
  foto: 'Podes trocar quando quiseres',
  perfil: 'A bio aparece logo abaixo do teu nome',
  marcaRedes: 'Obrigatório · pelo menos uma rede',
  nicho: 'Podes ter até 3 nichos',
  publico: 'Estimativa declarada · podes corrigir quando quiseres',
  dados: 'Nada disto é público',
  identidade: 'A decisão é de uma pessoa · não é automática',
  marcaEmpresa: 'O NIF serve para a factura · nunca é público',
  marcaPacote: 'Podes mudar de pacote quando o pacote pago existir',
};

/** A tipografia do P22, partilhada por todos os caminhos. */
function Titulo({ children }: { children: React.ReactNode }) { return <h2 className="p22-heading">{children}</h2>; }
function Sub({ children }: { children: React.ReactNode }) { return <p className="p22-sub">{children}</p>; }
function Nota({ children }: { children: React.ReactNode }) { return <p className="mt-3.5 text-[11.5px] font-bold leading-[1.45] text-dim">{children}</p>; }

function FanOrigin({ next }: { next: string }) {
  // A origem é o link real da navegação, não a pessoa fictícia do protótipo.
  if (next === '/' || !/^\/[a-z][a-z0-9_.-]{2,49}\/?$/.test(next) || RESERVED.includes(next.slice(1).replace(/\/$/, ''))) return null;
  return <div className="p22-link-preview"><span className="p22-network-avatar !size-[46px]" aria-hidden="true"><Icon name="user" className="size-5" /></span><div className="min-w-0 flex-1"><span className="p22-caption">Vieste por</span><p className="mt-0.5 truncate text-[14px] font-[900]">nadm.ao{next}</p></div><Flor className="size-[22px] shrink-0" fill="var(--color-lime-text)" /></div>;
}

function NetworkTotal({ accounts, chosen }: { accounts: SocialAccount[]; chosen: { platform: SocialPlatform; handle: string }[] }) {
  const ready = NETWORK_ORDER.flatMap(platform => {
    const selected = chosen.find(item => item.platform === platform);
    if (!selected) return [];
    const account = accounts.find(item => item.platform === platform && item.status === 'READY' && item.followers !== null && item.handle?.toLowerCase() === selected.handle.trim().replace(/^@/, '').toLowerCase());
    return account ? [account] : [];
  });
  const total = totalFollowers(ready);
  return <div className={`p22-reach ${total !== null ? 'is-ready' : ''}`} role="status">
    <Flor className="p22-reach-flower" fill="currentColor" />
    <div className="relative flex items-end justify-between gap-2.5"><div><p className="p22-reach-title">Alcance total</p><p className="p22-reach-total">{total !== null ? formatFollowers(total) : '—'}</p></div><p className="max-w-[16ch] text-right text-[11px] font-extrabold leading-[1.4] opacity-80">{ready.length ? `somado de ${ready.length} ${ready.length === 1 ? 'rede' : 'redes'} · aparece no teu perfil` : 'procura uma conta para começar a somar'}</p></div>
    <div className="p22-reach-bars" aria-hidden="true">{ready.length && total && total > 0n ? ready.map((account, index) => <span key={account.platform} style={{ flex: BigInt(account.followers!).toString(), minWidth: 8, background: `color-mix(in oklch,var(--color-lime-ink) ${70 - index * 22}%,transparent)` }} />) : <span style={{ flex: 1 }} />}</div>
  </div>;
}

function brandInitials(name: string) {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toLocaleUpperCase('pt-AO')).join('');
}

/** O procurador de nichos e sectores do design 6, com «escrever o meu». */
function Catalogo({ titulo, sub, preview, compact = false, catalogo, max, chosen, onChange, nota }: { titulo: string; sub: string; preview?: React.ReactNode; compact?: boolean; catalogo: readonly string[]; max: number; chosen: string[]; onChange: (chosen: string[]) => void; nota: string }) {
  const [query, setQuery] = useState('');
  const results = searchCatalogue(catalogo, query);
  const own = ownLabel(query);
  return <>
    {!compact ? <><Titulo>{titulo}</Titulo><Sub>{sub}</Sub>{preview}</> : <span className="p22-caption">{titulo}</span>}
    <label className="p22-field p22-search-field">
      <Icon name="search" className="size-[17px] shrink-0 text-dim" />
      <input aria-label={compact ? `Procurar ${titulo.toLowerCase()}` : 'Procurar'} value={query} onChange={event => setQuery(event.target.value.slice(0, 40))} placeholder="Procurar" />
      <span className="algarismos shrink-0 text-[10.5px] font-extrabold text-dim">{query ? results.length + (results.length === 1 ? ' resultado' : ' resultados') : catalogo.length + ' opções'}</span>
    </label>
    {chosen.length ? <div className="p22-catalogue-picked">{chosen.map(label => <button key={label} onClick={() => onChange(toggleChoice(chosen, label, max))} className="p22-catalogue-chip">{label}<Icon name="close" className="size-3" /></button>)}</div> : null}
    <div className="p22-catalogue-list">
      {results.map(label => {
        const on = chosen.includes(label);
        return <button key={label} onClick={() => onChange(toggleChoice(chosen, label, max))} aria-pressed={on} className={`p22-catalogue-row ${on ? 'is-selected' : ''}`}>
          <span className="min-w-0 flex-1 text-[13px] font-[900]">{label}</span><span className="p22-catalogue-checkbox">{on ? <Icon name="check" className="size-3" /> : null}</span>
        </button>;
      })}
      {!results.length ? <div className="p-[13px]"><p className="text-[13px] font-[1000]">Não encontrámos «{query}»</p><p className="mt-1 text-[11.5px] font-bold text-dim">Não faz mal — usa as tuas palavras.</p></div> : null}
      <button disabled={!own || chosen.includes(own)} onClick={() => onChange(toggleChoice(chosen, own, max))} className="p22-catalogue-custom">
        <Icon name="plus" className="size-3.5" />{own ? `Usar «${own}»` : 'Escreve acima para acrescentares o teu'}
      </button>
    </div>
    <Nota>{nota}</Nota>
  </>;
}

const GROUP_TITLE: Record<AudienceGroup, string> = { gender: 'Género de quem te segue', age: 'Idade de quem te segue', place: 'Onde vivem' };

/** Uma repartição do público: percentagens inteiras que têm de somar 100. */
function Reparticao({ group, audience, onChange }: { group: AudienceGroup; audience: Audience; onChange: (audience: Audience) => void }) {
  const labels = AUDIENCE_LABELS[group];
  const sum = audienceSum(audience[group]);
  const highest = Math.max(1, ...labels.map(label => audience[group][label] ?? 0));
  return <section className="p22-audience-card" aria-labelledby={'publico-' + group}>
    <div className="flex items-baseline justify-between gap-2">
      <h3 id={'publico-' + group} className="text-[13.5px] font-[1000]">{GROUP_TITLE[group]}</h3>
      <span className={`algarismos text-[10.5px] font-[1000] ${sum === 100 ? 'text-lime-text' : sum === 0 ? 'text-dim' : 'text-danger'}`}>{sum === 0 ? 'ainda a zero' : audienceNote(sum)}</span>
    </div>
    {group === 'age'
      ? <div className="mt-3 flex h-[84px] items-end gap-[7px]" aria-hidden="true">{labels.map(label => <span key={label} className={`flex-1 rounded-t-[10px] rounded-b ${audience[group][label] === highest && highest > 0 ? 'bg-lime' : 'bg-[color-mix(in_oklch,var(--color-lime)_40%,var(--color-surface2))]'}`} style={{ height: Math.max(6, (audience[group][label] ?? 0) / highest * 84), transition: 'height .3s cubic-bezier(.2,.8,.2,1)' }} />)}</div>
      : group === 'gender' ? <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-surface2" aria-hidden="true">{labels.map((label, i) => <span key={label} className={i === 0 ? 'bg-lime' : i === 1 ? 'bg-[color-mix(in_oklch,var(--color-lime)_45%,var(--color-surface2))]' : 'bg-dim'} style={{ width: (audience[group][label] ?? 0) + '%', transition: 'width .3s cubic-bezier(.2,.8,.2,1)' }} />)}</div> : null}
    <div className="mt-3 space-y-1.5">{labels.map((label, index) => <div key={label}>
      <div className="p22-audience-row">
        {group === 'gender' ? <span aria-hidden="true" className={`size-[9px] shrink-0 rounded-full ${index === 0 ? 'bg-lime' : index === 1 ? 'bg-[color-mix(in_oklch,var(--color-lime)_45%,var(--color-surface2))]' : 'bg-dim'}`} /> : null}
        <span className="min-w-0 flex-1 text-[12.5px] font-[900]">{label}</span>
        <span className="p22-audience-controls"><button aria-label={`Menos um por cento em ${label}`} onClick={() => onChange(stepAudience(audience, group, label, -1))} className="p22-audience-step"><span aria-hidden="true" className="text-[15px] font-[1000] leading-none">−</span></button>
          <output className="p22-audience-output">{audience[group][label] ?? 0}%</output>
          <button aria-label={`Mais um por cento em ${label}`} onClick={() => onChange(stepAudience(audience, group, label, 1))} className="p22-audience-step"><span aria-hidden="true" className="text-[15px] font-[1000] leading-none">+</span></button></span>
      </div>
      {group === 'place' ? <div className="mt-[5px] h-[5px] overflow-hidden rounded-full bg-surface2"><span className="block h-full rounded-full bg-lime" style={{ width: `${audience[group][label] ?? 0}%`, transition: 'width .3s cubic-bezier(.2,.8,.2,1)' }} /></div> : null}
    </div>)}</div>
  </section>;
}

/** O fim de cada caminho: dados próprios e nenhuma pessoa/seguidores fictícios. */
function Pronto({ kind, handle, brandName, accounts, onGo }: { kind: AccountKind | null; handle: string; brandName: string; accounts: SocialAccount[] | null; onGo: () => void }) {
  const [copied, setCopied] = useState(false);
  const reach = accounts ? totalFollowers(accounts) : null;
  const pending = accounts?.some(account => account.status === 'PENDING') ?? false;
  const failed = accounts?.filter(account => account.status === 'FAILED') ?? [];
  const creator = kind === 'creator';
  const brand = kind === 'brand';
  const total = flowTotal(kind);
  const steps = creator ? ['Pôr o link na bio do Instagram', 'Publicar algo para as pessoas verem', 'Configurar a disponibilidade das ofertas'] : brand ? ['Abrir o painel de campanhas', 'Pesquisar criadores', 'Iniciar uma proposta'] : ['Seguir os criadores que já vês nas redes', 'Ligar os avisos de publicações novas', 'Mandar uma mensagem ao criador'];
  async function copyLink() {
    try { await navigator.clipboard.writeText(`${window.location.origin}/${handle}`); setCopied(true); }
    catch { setCopied(false); }
  }
  return <Screen brand={brand} header={<><div className="flex h-9 items-center"><span className="text-[14px] font-[900]">{brand ? 'Conta de marca' : creator ? 'Conta de criador' : 'Conta de fã'}</span><span className="ml-auto text-[11.5px] font-bold text-dim">Tudo pronto</span></div><OnboardingProgress step={total} total={total} /></>} contentClassName="onboarding-content !px-[18px] !pt-2" footer={<><Botao bloco onClick={onGo}>{brand ? 'Ir para o painel da marca' : creator ? 'Ir para o meu painel' : 'Ir para o meu início'}</Botao><p className="mt-2 text-center text-[11px] font-bold text-dim">{brand ? 'A conta de marca vive neste navegador' : creator ? 'Tens uma oferta activa e o link pronto a partilhar' : 'O teu primeiro pedido pode ser uma mensagem grátis'}</p></>}>
    <div className="p22-ready">
      <Flor className="p22-stamp size-16" fill="var(--color-lime-text)" />
      <h1>{brand ? 'Pronto para contratar' : creator ? 'Perfil criado' : 'Estás dentro'}</h1>
      <p>{brand ? 'Organiza propostas e campanhas a partir do painel da marca.' : creator ? 'Põe este link na bio do Instagram. É por aí que entram os pedidos.' : 'Segue quem já vês nas redes. O teu início passa a mostrar só o que eles publicam.'}</p>
      {brand ? <div className="p22-reach is-ready mt-5 w-full text-left"><Flor className="p22-reach-flower" fill="currentColor" /><div className="relative flex items-center gap-3"><span className="p22-brand-mono">{brandInitials(brandName)}</span><div className="min-w-0"><span className="p22-caption !text-lime-ink/70">Conta de marca activa</span><p className="truncate text-[20px] font-[1000] tracking-[-.035em]">{brandName}</p></div></div><div className="relative mt-[18px] grid grid-cols-2 gap-3 border-t border-lime-ink/15 pt-[15px]"><div><span className="p22-caption !text-lime-ink/70">Alcance da marca</span><p className="mt-1 text-[22px] font-[1000]">{reach !== null ? formatFollowers(reach) : 'por consultar'}</p></div><div><span className="p22-caption !text-lime-ink/70">Pacote</span><p className="mt-1 text-[17px] font-[1000]">Marca</p></div></div><p className="relative mt-3 text-[12px] font-extrabold">O alcance aparece apenas quando uma rede pública devolver seguidores. Marca Plus e equipa paga ainda não estão activos.</p></div> : null}
    </div>
    {creator ? <>
      <div className="p22-ready-link"><div className="min-w-0 flex-1"><span className="p22-caption">O teu link</span><p className="mt-0.5 truncate text-[15px] font-[1000] tracking-[-.02em]">nadm.ao/{handle}</p></div><button className="shrink-0 rounded-full bg-lime px-[13px] py-2 text-[12px] font-[1000] text-lime-ink" onClick={() => void copyLink()}>{copied ? 'Copiado' : 'Copiar'}</button></div>
      {accounts?.length ? <div className={`${CARD} mt-3 text-left`}>
        <Rotulo>Alcance somado</Rotulo>
        <p className="algarismos mt-1 text-[26px] font-[1000] tracking-[-.04em]">{reach !== null ? formatFollowers(reach) : pending ? 'a ler…' : 'sem contagem'}</p>
        <p className="mt-1 text-[11.5px] font-bold text-dim">{pending ? 'A leitura das contas públicas ainda está a correr. Aparece no teu perfil quando terminar.' : reach !== null ? 'Soma das redes que indicaste. Pode incluir as mesmas pessoas.' : 'Nenhuma rede devolveu contagem pública.'}</p>
        {failed.length ? <p className="mt-2 text-[11px] font-bold text-danger">{socialErrorMessage(failed[0].errorCode)}</p> : null}
      </div> : null}
      <LinkBotao href={'/' + handle} variante="secundario" bloco className="mt-4">Ver o meu perfil</LinkBotao>
    </> : null}
    <ol className="p22-ready-checklist">{steps.map((item, i) => <li key={item}><span className="p22-ready-number">{i + 1}</span><span className="min-w-0 flex-1">{item}</span><Icon name="arrow" className="size-[14px] text-dim" /></li>)}</ol>
  </Screen>;
}
