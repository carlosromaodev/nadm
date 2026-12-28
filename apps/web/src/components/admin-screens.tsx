'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api, NOME_DA_DIVERGENCIA, type AuditEntry, type PlatformMetrics, type ReconciliationFinding } from '@/lib/api';
import { ADMIN_ROLES, type AdminArea } from '@/lib/admin-areas';
import { formatMoney } from '@/lib/money';
import { useResource, type ViewerProfile } from '@/lib/viewer-data';
import { ACarregar } from './states';
import { ConfirmSheet } from './confirm-sheet';
import { Chip, LoadError } from './viewer-ui';
import { Botao, Vazio } from './ui';
import { Icon } from './icon';

/**
 * Os ecrãs da consola que lêem dados reais, e o cartão que explica os que ainda
 * não lêem nada.
 *
 * A regra que vale para todos: **nenhum número é inventado**. Onde a API não
 * mede, o ecrã diz o que falta medir em vez de desenhar uma tabela de exemplo.
 */

const kz = (minor: string) => formatMoney({ amount: minor, currency: 'AOA' });

/** O cabeçalho comum: quatro números e uma frase. */
export function AdminKpis({ items }: { items: { rotulo: string; valor: string | number; nota: string; tom?: string }[] }) {
  return <section className="admin-kpis">{items.map(item => <article key={item.rotulo} className="admin-kpi" data-tom={item.tom ?? 'neutro'}>
    <p className="admin-kpi-label"><i aria-hidden="true" />{item.rotulo}</p>
    <p className="algarismos admin-kpi-value">{item.valor}</p>
    <p className="admin-kpi-note">{item.nota}</p>
  </article>)}</section>;
}

/**
 * O estado vazio de uma área que ainda não tem dados.
 *
 * Fala para quem está ao balcão, não para quem escreve o código: diz o que a
 * área faz e que ainda não há nada para ver. O detalhe técnico do que falta no
 * servidor está em `docs/design-v7-admin.md`, que é onde serve.
 *
 * Não se desenha uma tabela de exemplo. Numa consola que decide dinheiro, um
 * número inventado é pior do que um ecrã vazio.
 */
export function AdminPorLigar({ area }: { area: AdminArea }) {
  return <Vazio titulo="Ainda não há nada aqui" texto={`${area.sub} Esta área ainda não recebe dados.`} />;
}

/** A nota do que a área não faz — dita a quem a vai usar. */
export function AdminNotaParcial({ children }: { children: React.ReactNode }) {
  return <p className="admin-partial"><Icon name="shield" className="size-[14px]" /><span>{children}</span></p>;
}

// ──────────────────────────────────────────────────────────── Visão

export function AdminVisao({ metrics, findings, onAbrir }: { metrics: PlatformMetrics; findings: ReconciliationFinding[]; onAbrir: (key: string) => void }) {
  const abertas = findings.filter(finding => finding.status === 'OPEN');
  const criticas = abertas.filter(finding => finding.severity === 'CRITICAL');
  const linhas: { rotulo: string; valor: string; nota: string; area: string }[] = [
    { rotulo: 'Disputas abertas', valor: String(metrics.filas.disputasAbertas), nota: 'escrow travado até haver decisão', area: 'disputas' },
    { rotulo: 'Identidades por decidir', valor: String(metrics.filas.identidadesPorDecidir), nota: 'aprovar é o que eleva o nível', area: 'kyc' },
    { rotulo: 'Levantamentos por decidir', valor: String(metrics.filas.levantamentosPorDecidir), nota: 'ordem confirmada por uma pessoa', area: 'levantamentos' },
    { rotulo: 'Divergências abertas', valor: String(abertas.length), nota: criticas.length ? `${criticas.length} crítica(s)` : 'nenhuma crítica', area: 'carteiras' },
    { rotulo: 'Retido', valor: kz(metrics.dinheiro.retidoMinor), nota: 'travado até cada pedido fechar', area: 'pedidos' },
    { rotulo: 'Libertado', valor: kz(metrics.dinheiro.libertadoMinor), nota: 'já pago a quem entregou', area: 'pagamentos' },
    { rotulo: 'Devolvido', valor: kz(metrics.dinheiro.devolvidoMinor), nota: 'de volta a quem comprou', area: 'pagamentos' },
    { rotulo: 'Pedidos criados', valor: String(metrics.negocio.dealsCriados), nota: `${metrics.negocio.dealsAceites} aceites · ${metrics.negocio.dealsConcluidos} concluídos`, area: 'pedidos' },
    { rotulo: 'Pedidos disputados', valor: String(metrics.negocio.dealsDisputados), nota: 'do total criado', area: 'disputas' },
    { rotulo: 'Eventos por despachar', valor: String(metrics.integridade.eventosPorProcessar), nota: 'outbox à espera do trabalhador', area: 'notificacoes' },
    { rotulo: 'Intenções presas', valor: String(metrics.integridade.intencoesPresas), nota: 'pagamento começado e não fechado', area: 'pagamentos' },
    { rotulo: 'Divergências por fechar', valor: String(metrics.integridade.divergenciasAbertas), nota: 'detectadas, não corrigidas', area: 'carteiras' },
  ];
  return <>
    <div className="admin-grid-12">{linhas.map(linha => <button key={linha.rotulo} type="button" className="admin-tile" onClick={() => onAbrir(linha.area)}>
      <span className="admin-tile-label">{linha.rotulo}</span>
      <span className="algarismos admin-tile-value">{linha.valor}</span>
      <span className="admin-tile-note">{linha.nota}</span>
    </button>)}</div>
    <p className="admin-partial"><Icon name="shield" className="size-[14px]" /><span>A reconciliação detecta, regista e alerta. <b>Não corrige nada</b> — quem decide é uma pessoa, e o que decidiu fica na auditoria (SDD §11.5).</span></p>
  </>;
}

export function AdminAnalytics({ metrics }: { metrics: PlatformMetrics }) {
  const criados = metrics.negocio.dealsCriados;
  const taxa = (valor: number) => (criados ? `${Math.round(valor * 100 / criados)}%` : '—');
  return <>
    <AdminKpis items={[
      { rotulo: 'Pedidos criados', valor: criados, nota: 'desde o início', tom: 'identidade' },
      { rotulo: 'Aceites', valor: taxa(metrics.negocio.dealsAceites), nota: `${metrics.negocio.dealsAceites} de ${criados}`, tom: 'levantamento' },
      { rotulo: 'Concluídos', valor: taxa(metrics.negocio.dealsConcluidos), nota: `${metrics.negocio.dealsConcluidos} de ${criados}`, tom: 'levantamento' },
      { rotulo: 'Disputados', valor: taxa(metrics.negocio.dealsDisputados), nota: `${metrics.negocio.dealsDisputados} de ${criados}`, tom: 'disputa' },
    ]} />
    <div className="admin-pair">
      <div className="admin-panel"><h3>O dinheiro que passou</h3>
        <dl className="admin-dl">
          <div><dt>Retido agora</dt><dd className="algarismos">{kz(metrics.dinheiro.retidoMinor)}</dd></div>
          <div><dt>Libertado a criadores</dt><dd className="algarismos">{kz(metrics.dinheiro.libertadoMinor)}</dd></div>
          <div><dt>Devolvido a compradores</dt><dd className="algarismos">{kz(metrics.dinheiro.devolvidoMinor)}</dd></div>
        </dl>
        <p className="admin-panel-note">Somas do razão, em cêntimos inteiros. A taxa da NaDM não aparece aqui porque é uma conta por pedido, não um total medido.</p>
      </div>
      <div className="admin-panel"><h3>Funil do desenho</h3>
        <p className="admin-panel-note">O quadro de analytics mostra visita ao perfil, abertura de oferta, briefing começado, pagamento e entrega. Destes cinco passos, a NaDM só regista os dois últimos: <b>não se conta uma visita que nunca foi recolhida</b>.</p>
      </div>
    </div>
  </>;
}

export function AdminSistema({ metrics }: { metrics: PlatformMetrics }) {
  const saudavel = metrics.integridade.eventosPorProcessar === 0 && metrics.integridade.intencoesPresas === 0;
  return <>
    <AdminKpis items={[
      { rotulo: 'Outbox por despachar', valor: metrics.integridade.eventosPorProcessar, nota: metrics.integridade.eventosPorProcessar ? 'o trabalhador está atrás' : 'tudo despachado', tom: metrics.integridade.eventosPorProcessar ? 'disputa' : 'levantamento' },
      { rotulo: 'Intenções presas', valor: metrics.integridade.intencoesPresas, nota: 'pagamento começado e não fechado', tom: metrics.integridade.intencoesPresas ? 'identidade' : 'levantamento' },
      { rotulo: 'Divergências abertas', valor: metrics.integridade.divergenciasAbertas, nota: 'detectadas pelo cruzamento', tom: metrics.integridade.divergenciasAbertas ? 'disputa' : 'levantamento' },
      { rotulo: 'Estado', valor: saudavel ? 'Em dia' : 'A recuperar', nota: 'pelos três sinais acima', tom: saudavel ? 'levantamento' : 'identidade' },
    ]} />
  </>;
}

// ──────────────────────────────────────────────────────────── Auditoria

const ACCOES = ['Tudo', 'Disputas', 'Levantamentos', 'Identidade', 'Conversas', 'Contas'] as const;
type FiltroAuditoria = (typeof ACCOES)[number];

/** O prefixo de acção que cada filtro deixa passar. */
export function filtraAuditoria(entries: AuditEntry[], filtro: FiltroAuditoria): AuditEntry[] {
  if (filtro === 'Tudo') return entries;
  const prefixos: Record<Exclude<FiltroAuditoria, 'Tudo'>, string[]> = {
    Disputas: ['dispute.'],
    Levantamentos: ['payout.'],
    Identidade: ['identity.'],
    Conversas: ['admin.conversation'],
    Contas: ['user.', 'profile.'],
  };
  return entries.filter(entry => prefixos[filtro].some(prefix => entry.action.startsWith(prefix)));
}

export function AdminAuditoria({ userId }: { userId: string }) {
  const [filtro, setFiltro] = useState<FiltroAuditoria>('Tudo');
  const audit = useResource<{ data: AuditEntry[] }>('/admin/audit?limit=200', userId);
  if (audit.loading) return <ACarregar />;
  if (audit.error) return <LoadError message={audit.error} retry={audit.retry} />;
  const todas = audit.data?.data ?? [];
  const linhas = filtraAuditoria(todas, filtro);
  const hoje = new Date().toDateString();
  return <>
    <AdminKpis items={[
      { rotulo: 'Registos lidos', valor: todas.length, nota: 'as 200 entradas mais recentes', tom: 'identidade' },
      { rotulo: 'Hoje', valor: todas.filter(entry => new Date(entry.createdAt).toDateString() === hoje).length, nota: 'acções registadas no dia', tom: 'levantamento' },
      { rotulo: 'Acessos a conversas', valor: filtraAuditoria(todas, 'Conversas').length, nota: 'cada um com disputa aberta (RN-064)', tom: 'disputa' },
      { rotulo: 'Decisões de dinheiro', valor: filtraAuditoria(todas, 'Levantamentos').length + filtraAuditoria(todas, 'Disputas').length, nota: 'disputas e levantamentos', tom: 'retido' },
    ]} />
    <div className="w6-filters" role="group" aria-label="Filtrar a auditoria">{ACCOES.map(value => <Chip key={value} selected={value === filtro} onClick={() => setFiltro(value)}>{value}</Chip>)}</div>
    {linhas.length ? <div className="admin-table" role="table" aria-label="Registo de auditoria">
      <div className="admin-table-head admin-audit-row" role="row"><span role="columnheader">Quando</span><span role="columnheader">Quem</span><span role="columnheader">Acção</span><span role="columnheader">Sobre</span></div>
      {linhas.map(entry => <div key={entry.id} className="admin-table-row admin-audit-row" role="row">
        <span className="algarismos" role="cell">{new Date(entry.createdAt).toLocaleString('pt-AO')}</span>
        <span role="cell">{entry.actorKind === 'ADMIN' ? 'Administração' : entry.actorKind === 'SYSTEM' ? 'Sistema' : 'Utilizador'}<small className="algarismos">{entry.actorUserId ? entry.actorUserId.slice(0, 8) : '—'}</small></span>
        <span role="cell"><b>{entry.action}</b></span>
        <span role="cell">{entry.subjectType}<small className="algarismos">{entry.subjectId.slice(0, 8)}</small></span>
      </div>)}
    </div> : <Vazio titulo="Sem registos nesta vista" texto="A auditoria só se acrescenta; se está vazia é porque nada aconteceu nesta categoria." />}
    <p className="admin-partial"><Icon name="shield" className="size-[14px]" /><span>O registo não se edita nem se apaga, nem pela direcção. O que aqui está é o que aconteceu.</span></p>
  </>;
}

// ──────────────────────────────────────────────────────────── Contas

export function AdminCriadores({ perfis }: { perfis: ViewerProfile[] }) {
  const disponiveis = perfis.filter(profile => profile.availabilityStatus === 'AVAILABLE');
  const verificados = perfis.filter(profile => profile.verified);
  const comOfertas = perfis.filter(profile => profile.offers.length > 0);
  return <>
    <AdminKpis items={[
      { rotulo: 'Perfis publicados', valor: perfis.length, nota: 'visíveis em Descobrir', tom: 'identidade' },
      { rotulo: 'A aceitar pedidos', valor: disponiveis.length, nota: `${perfis.length - disponiveis.length} em pausa ou sem vagas`, tom: 'levantamento' },
      { rotulo: 'Verificados', valor: verificados.length, nota: 'identidade aprovada pela NaDM', tom: 'retido' },
      { rotulo: 'Com ofertas', valor: comOfertas.length, nota: 'têm pelo menos uma à venda', tom: 'levantamento' },
    ]} />
    <div className="admin-table" role="table" aria-label="Criadores com perfil publicado">
      <div className="admin-table-head admin-creator-row" role="row"><span role="columnheader">Criador</span><span role="columnheader">Categoria</span><span role="columnheader">Ofertas</span><span role="columnheader">Resposta</span><span role="columnheader">Estado</span></div>
      {perfis.map(profile => <div key={profile.id} className="admin-table-row admin-creator-row" role="row">
        <span role="cell"><b>{profile.displayName}</b><small>nadm.ao/{profile.handle}</small></span>
        <span role="cell">{profile.category ?? '—'}{profile.location ? ` · ${profile.location}` : ''}</span>
        <span className="algarismos" role="cell">{profile.offers.length}</span>
        <span className="algarismos" role="cell">{profile.responseTimeHours ? `${profile.responseTimeHours} h` : '—'}</span>
        <span role="cell"><em className={`admin-state ${profile.availabilityStatus === 'AVAILABLE' ? 'ok' : 'espera'}`}>{profile.availabilityStatus === 'AVAILABLE' ? 'A aceitar' : profile.availabilityStatus === 'PAUSED' ? 'Em pausa' : 'Sem vagas'}</em></span>
      </div>)}
    </div>
    {!perfis.length && <Vazio titulo="Sem perfis publicados" texto="Nenhum criador publicou ainda o seu perfil." />}
  </>;
}

export function AdminPerfis({ perfis }: { perfis: ViewerProfile[] }) {
  return <div className="admin-table" role="table" aria-label="Perfis públicos">
    <div className="admin-table-head admin-profile-row" role="row"><span role="columnheader">Perfil</span><span role="columnheader">Link</span><span role="columnheader">Selo</span><span role="columnheader">Visibilidade</span></div>
    {perfis.map(profile => <div key={profile.id} className="admin-table-row admin-profile-row" role="row">
      <span role="cell"><b>{profile.displayName}</b><small>{profile.bio ? profile.bio.slice(0, 60) : 'Sem descrição'}</small></span>
      <span role="cell"><Link href={`/${profile.handle}`} className="admin-link">nadm.ao/{profile.handle}</Link></span>
      <span role="cell"><em className={`admin-state ${profile.verified ? 'ok' : 'neutro'}`}>{profile.verified ? 'Verificado' : 'Sem selo'}</em></span>
      <span role="cell"><em className="admin-state ok">Público</em></span>
    </div>)}
  </div>;
}

/**
 * Suspender e repor uma conta (RN-057).
 *
 * Existe no servidor desde F10 e nunca teve interface. O identificador vem da
 * auditoria ou de uma disputa, porque não há listagem de contas — e é por isso
 * que o campo é um `uuid` escrito à mão em vez de uma linha de tabela.
 */
export function AdminContas({ userId, onChanged }: { userId: string; onChanged: () => void }) {
  const [alvo, setAlvo] = useState('');
  const [motivo, setMotivo] = useState('');
  const [accao, setAccao] = useState<'suspend' | 'reinstate' | null>(null);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const [feito, setFeito] = useState('');
  const valido = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(alvo.trim());

  async function confirmar() {
    if (!accao || busy) return;
    setBusy(true);
    setErro('');
    try {
      await api(`/admin/users/${alvo.trim()}/${accao}`, {
        method: 'POST',
        actorUserId: userId,
        body: accao === 'suspend' ? { reason: motivo.trim() } : { note: motivo.trim() },
      });
      setFeito(accao === 'suspend' ? 'Conta suspensa. A decisão ficou na auditoria.' : 'Conta reposta. A decisão ficou na auditoria.');
      setMotivo('');
      setAccao(null);
      onChanged();
    } catch (cause) {
      setErro(cause instanceof Error ? cause.message : 'Não foi possível concluir.');
      setAccao(null);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <div className="admin-panel">
      <h3>Suspender ou repor uma conta</h3>
      <p className="admin-panel-note">O identificador é o do utilizador, não o do perfil. Copia-o de uma linha da auditoria ou de uma disputa.</p>
      <label className="admin-field">Identificador da conta<input value={alvo} onChange={event => { setAlvo(event.target.value); setFeito(''); }} placeholder="00000000-0000-4000-8000-000000000000" aria-label="Identificador da conta" className="v4-field algarismos" /></label>
      <label className="admin-field">Motivo, que fica no registo<textarea value={motivo} onChange={event => setMotivo(event.target.value)} rows={3} maxLength={2000} aria-label="Motivo, que fica no registo" className="v4-field" /></label>
      <div className="admin-actions">
        <Botao variante="secundario" disabled={!valido || !motivo.trim()} onClick={() => setAccao('suspend')}>Suspender conta</Botao>
        <Botao disabled={!valido || !motivo.trim()} onClick={() => setAccao('reinstate')}>Repor conta</Botao>
      </div>
      {!valido && alvo.trim() && <p role="alert" className="admin-error">Isto não é um identificador de conta válido.</p>}
      {erro && <p role="alert" className="admin-error">{erro}</p>}
      {feito && <p role="status" className="admin-done">{feito}</p>}
    </div>
    {accao && <ConfirmSheet
      title={accao === 'suspend' ? 'Suspender esta conta?' : 'Repor esta conta?'}
      confirmLabel="Confirmar decisão" cancelLabel="Voltar" busy={busy}
      onCancel={() => setAccao(null)} onConfirm={() => void confirmar()}>
      <p>{accao === 'suspend'
        ? 'A pessoa deixa de poder entrar e de receber pedidos novos. Os pedidos em curso não são cancelados por isto.'
        : 'A conta volta a funcionar como antes da suspensão.'}</p>
      <p className="mt-3 whitespace-pre-wrap rounded-2xl bg-wash p-3">{motivo.trim()}</p>
    </ConfirmSheet>}
  </>;
}

// ──────────────────────────────────────────────────────────── Conteúdo

export function AdminConteudo({ perfis, userId }: { perfis: ViewerProfile[]; userId: string }) {
  const [handle, setHandle] = useState(perfis[0]?.handle ?? '');
  const conteudo = useResource<{ items: { id: string; kind: string; title: string | null; caption: string; visibility: string; price: { amount: string; currency: string } | null; publishedAt: string }[] }>(handle ? `/profiles/${encodeURIComponent(handle)}/content` : null, userId);
  const items = conteudo.data?.items ?? [];
  return <>
    <div className="w6-filters" role="group" aria-label="Escolher criador">{perfis.slice(0, 12).map(profile => <Chip key={profile.handle} selected={profile.handle === handle} onClick={() => setHandle(profile.handle)}>{profile.displayName}</Chip>)}</div>
    {!handle ? <Vazio titulo="Sem perfis publicados" texto="Não há catálogo para abrir." />
      : conteudo.loading ? <ACarregar />
      : conteudo.error ? <LoadError message={conteudo.error} retry={conteudo.retry} />
      : items.length ? <div className="admin-table" role="table" aria-label={`Conteúdo de ${handle}`}>
        <div className="admin-table-head admin-content-row" role="row"><span role="columnheader">Conteúdo</span><span role="columnheader">Tipo</span><span role="columnheader">Acesso</span><span role="columnheader">Preço</span><span role="columnheader">Publicado</span></div>
        {items.map(item => <div key={item.id} className="admin-table-row admin-content-row" role="row">
          <span role="cell"><b>{item.title || item.caption.slice(0, 50) || 'Sem título'}</b></span>
          <span role="cell">{item.kind}</span>
          <span role="cell"><em className={`admin-state ${item.visibility === 'PUBLIC' ? 'ok' : 'espera'}`}>{item.visibility === 'PUBLIC' ? 'Livre' : item.visibility === 'MEMBERS' ? 'Membros' : 'Pago'}</em></span>
          <span className="algarismos" role="cell">{item.price ? formatMoney(item.price) : '—'}</span>
          <span className="algarismos" role="cell">{new Date(item.publishedAt).toLocaleDateString('pt-AO')}</span>
        </div>)}
      </div> : <Vazio titulo="Sem publicações" texto="Este criador ainda não publicou nada." />}
  </>;
}

// ──────────────────────────────────────────────────────────── Dinheiro

export function AdminPagamentos({ metrics, findings }: { metrics: PlatformMetrics; findings: ReconciliationFinding[] }) {
  const doDinheiro = findings.filter(finding => finding.status === 'OPEN' && finding.subjectType !== 'wallet');
  return <>
    <AdminKpis items={[
      { rotulo: 'Intenções presas', valor: metrics.integridade.intencoesPresas, nota: 'começadas e não fechadas', tom: 'identidade' },
      { rotulo: 'Libertado', valor: kz(metrics.dinheiro.libertadoMinor), nota: 'saiu do escrow para criadores', tom: 'levantamento' },
      { rotulo: 'Devolvido', valor: kz(metrics.dinheiro.devolvidoMinor), nota: 'voltou a quem comprou', tom: 'retido' },
      { rotulo: 'Divergências', valor: doDinheiro.length, nota: 'por cruzar com o extracto', tom: doDinheiro.length ? 'disputa' : 'levantamento' },
    ]} />
    <AdminDivergencias findings={doDinheiro} vazio="Nada por reconciliar no pagamento." />
  </>;
}

export function AdminCarteiras({ findings }: { findings: ReconciliationFinding[] }) {
  const carteira = findings.filter(finding => finding.status === 'OPEN' && finding.kind === 'WALLET_DIVERGENCE');
  return <>
    <div className="admin-panel admin-panel-rule">
      <h3>Não existe «alterar saldo»</h3>
      <p>O saldo é o resultado dos movimentos do razão, não um campo (RN-050). A carteira é uma projecção recalculável, e quando ela e o razão não batem certo é a projecção que está errada — nunca o razão. Corrigir é lançar, e lançar é uma transacção que soma zero.</p>
    </div>
    <AdminDivergencias findings={carteira} vazio="A projecção bate certo com o razão." />
  </>;
}

function AdminDivergencias({ findings, vazio }: { findings: ReconciliationFinding[]; vazio: string }) {
  if (!findings.length) return <Vazio titulo="Nada por resolver" texto={vazio} />;
  return <div className="admin-table" role="table" aria-label="Divergências detectadas">
    <div className="admin-table-head admin-finding-row" role="row"><span role="columnheader">Divergência</span><span role="columnheader">Sobre</span><span role="columnheader">Gravidade</span><span role="columnheader">Detectada</span></div>
    {findings.map(finding => <div key={finding.id} className="admin-table-row admin-finding-row" role="row">
      <span role="cell"><b>{NOME_DA_DIVERGENCIA[finding.kind] ?? finding.kind}</b><small>{finding.detail}</small></span>
      <span role="cell">{finding.subjectType}<small className="algarismos">{finding.subjectId.slice(0, 8)}</small></span>
      <span role="cell"><em className={`admin-state ${finding.severity === 'CRITICAL' ? 'mau' : 'espera'}`}>{finding.severity === 'CRITICAL' ? 'crítica' : 'aviso'}</em></span>
      <span className="algarismos" role="cell">{new Date(finding.detectedAt).toLocaleString('pt-AO')}</span>
    </div>)}
  </div>;
}

export function AdminNotificacoes({ metrics }: { metrics: PlatformMetrics }) {
  return <>
    <AdminKpis items={[
      { rotulo: 'Por despachar', valor: metrics.integridade.eventosPorProcessar, nota: 'eventos no outbox', tom: metrics.integridade.eventosPorProcessar ? 'disputa' : 'levantamento' },
      { rotulo: 'SMS', valor: 'Real', nota: 'pelo parceiro configurado', tom: 'levantamento' },
      { rotulo: 'Push', valor: 'Falso', nota: 'canal de desenvolvimento', tom: 'identidade' },
      { rotulo: 'Email', valor: 'Falso', nota: 'canal de desenvolvimento', tom: 'identidade' },
    ]} />
    <div className="admin-panel"><h3>A ordem que não se inverte</h3>
      <p className="admin-panel-note">A entrega é gravada <b>antes</b> de ser enviada. Entre as duas pode falhar tudo: perder uma notificação é recuperável por quem abre a aplicação, duplicá-la não se desfaz. O silêncio nocturno adia até às 7h — não descarta.</p>
    </div>
  </>;
}

// ──────────────────────────────────────────────────────────── Plataforma

export function AdminEquipa() {
  return <>
    <div className="admin-panel admin-panel-rule">
      <h3>O que o servidor impõe hoje</h3>
      <p>Um papel: <code>ADMIN</code>. O <code>RolesGuard</code> é o único sítio do produto onde o papel decide o acesso, e só em <code>/admin/**</code>. Devolve <b>403</b>, não 404: aqui a existência do recurso não é segredo. Em todo o resto da NaDM a pergunta é a relação com o recurso, não o papel.</p>
    </div>
    <div className="admin-panel">
      <h3>Os nove papéis do desenho</h3>
      <p className="admin-panel-note">Especificação, não configuração: nenhum destes papéis existe no servidor, e esta consola não os simula. Separá-los é uma decisão de modelo — quem a tomar tem de decidir também o que acontece a quem já é administração.</p>
      <div className="admin-roles">{ADMIN_ROLES.map(role => <div key={role.key}>
        <b>{role.nome}</b>
        <small>{role.resumo}</small>
      </div>)}</div>
    </div>
  </>;
}
