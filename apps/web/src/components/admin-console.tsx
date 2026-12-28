'use client';

import { useState } from 'react';
import { api, NOME_DA_DIVERGENCIA, type AuditEntry, type DealDetail, type Dispute, type IdentityVerification, type Payout, type ReconciliationFinding } from '@/lib/api';
import { estadoVisual } from '@/lib/deal-state';
import { formatMoney } from '@/lib/money';
import { useResource } from '@/lib/viewer-data';
import { ACarregar } from './states';
import { ConfirmSheet } from './confirm-sheet';
import { Chip, LoadError } from './viewer-ui';
import { Botao, Vazio } from './ui';
import { Icon } from './icon';

/**
 * A consola de operação (W6).
 *
 * **Uma fila, um caso.** O design junta disputas, identidade, levantamentos e
 * divergências numa tabela e abre o caso escolhido ao lado, com os dois lados,
 * os registos e a decisão. Era isso que faltava: antes havia duas filas e dois
 * detalhes, e quem decidia tinha de saltar entre eles.
 *
 * Três coisas que esta consola não faz, por decisão e não por esquecimento:
 *
 * 1. **Não há prazo de serviço.** O design mostra «-4h» e «fora de prazo»; o
 *    produto não tem SLA definido no SDD, e inventá-lo aqui seria criar uma
 *    regra de negócio na interface. A coluna mostra a idade do caso, que é real,
 *    e a fila ordena-se por antiguidade — a atribuição que o design descreve.
 * 2. **Não há atribuição a operador.** Sem «Meus» não há filtro «Meus»; os
 *    filtros são por tipo de caso.
 * 3. **A conversa de uma disputa só é lida quando o caso é aberto**, porque cada
 *    leitura escreve na auditoria (RN-064). Preencher a coluna «Retido» de toda
 *    a fila obrigaria a ler todas as conversas — trinta intrusões para desenhar
 *    uma coluna.
 */

type QueueDispute = Dispute & { dealId: string };
export type Selection =
  | { kind: 'dispute'; item: QueueDispute }
  | { kind: 'identity'; item: IdentityVerification }
  | { kind: 'payout'; item: Payout }
  | { kind: 'finding'; item: ReconciliationFinding };
type Action = { title: string; path: string; body?: unknown; consequence: string };

const FILTROS = ['Todos', 'Disputas', 'Identidade', 'Levantamentos', 'Divergências'] as const;
type Filtro = (typeof FILTROS)[number];

/**
 * As acções que a auditoria registou como decisão de operação. É esta lista que
 * conta para «decididos hoje» — qualquer outra entrada é actividade do produto,
 * não trabalho do turno.
 */
export const ACCOES_DE_DECISAO = [
  'dispute.resolved',
  'identity.approved',
  'identity.rejected',
  'payout.approved',
  'payout.processing',
  'payout.paid',
  'payout.failed',
  'reconciliation.resolved',
  'reconciliation.accepted',
  'user.suspended',
  'user.reinstated',
];

/** A idade do caso por palavras. Sem prazo de serviço, é isto que a fila mede. */
export function idadeDoCaso(iso: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - Date.parse(iso)) / 60000);
  if (!Number.isFinite(minutes)) return '—';
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} h`;
  return `${Math.floor(minutes / 1440)} d`;
}

/** Quantas decisões o turno registou hoje, lidas da auditoria. */
export function decididosHoje(entries: AuditEntry[], now: Date): number {
  return entries.filter(entry => ACCOES_DE_DECISAO.includes(entry.action)
    && new Date(entry.createdAt).toDateString() === now.toDateString()).length;
}

const PREFIXO = { dispute: 'D', identity: 'K', payout: 'P', finding: 'R' } as const;
const NOME_DO_TIPO = { dispute: 'Disputa', identity: 'Identidade', payout: 'Levantamento', finding: 'Divergência' } as const;
const ESTADO_DO_LEVANTAMENTO: Record<Payout['status'], string> = {
  REQUESTED: 'Pedido', APPROVED: 'Aprovado', PROCESSING: 'Em processamento',
  PAID: 'Pago', FAILED: 'Falhado', CANCELLED: 'Cancelado',
};

interface QueueRow {
  id: string;
  selection: Selection;
  kind: keyof typeof PREFIXO;
  caso: string;
  assunto: string;
  nota: string;
  quem: string;
  valor: string | null;
  openedAt: string;
  urgente: boolean;
}

export function filaDeTrabalho(sources: {
  disputes: QueueDispute[];
  identities: IdentityVerification[];
  payouts: Payout[];
  findings: ReconciliationFinding[];
}): QueueRow[] {
  const rows: QueueRow[] = [
    ...sources.disputes.map((item): QueueRow => ({
      id: `dispute:${item.id}`, selection: { kind: 'dispute', item }, kind: 'dispute',
      caso: `#D-${item.id.slice(0, 6)}`, assunto: item.reason, nota: 'Escrow travado até haver decisão',
      quem: 'Comprador ↔ criador', valor: null, openedAt: item.openedAt, urgente: true,
    })),
    ...sources.identities.filter(item => item.status === 'PENDING').map((item): QueueRow => ({
      id: `identity:${item.id}`, selection: { kind: 'identity', item }, kind: 'identity',
      caso: `#K-${item.id.slice(0, 6)}`, assunto: `${item.documentType} por verificar`, nota: `Documento ${item.documentNumber}`,
      quem: item.fullName, valor: null, openedAt: item.submittedAt, urgente: false,
    })),
    ...sources.payouts.filter(item => ['REQUESTED', 'APPROVED', 'PROCESSING'].includes(item.status)).map((item): QueueRow => ({
      id: `payout:${item.id}`, selection: { kind: 'payout', item }, kind: 'payout',
      caso: `#P-${item.id.slice(0, 6)}`, assunto: ESTADO_DO_LEVANTAMENTO[item.status], nota: `${item.method === 'MULTICAIXA_EXPRESS' ? 'Express' : 'Transferência'} · ${item.destination}`,
      quem: item.destination, valor: formatMoney(item.net), openedAt: item.requestedAt, urgente: item.status === 'PROCESSING',
    })),
    ...sources.findings.filter(item => item.status === 'OPEN').map((item): QueueRow => ({
      id: `finding:${item.id}`, selection: { kind: 'finding', item }, kind: 'finding',
      caso: `#R-${item.id.slice(0, 6)}`, assunto: NOME_DA_DIVERGENCIA[item.kind] ?? item.kind, nota: item.detail,
      quem: `${item.subjectType} · ${item.subjectId.slice(0, 8)}`, valor: null, openedAt: item.detectedAt,
      urgente: item.severity === 'CRITICAL',
    })),
  ];
  // Antiguidade primeiro: é a ordem de atribuição que o design descreve.
  return rows.sort((a, b) => a.openedAt.localeCompare(b.openedAt));
}

export function AdminQueue({ userId, findings, onChanged, inicial = 'Todos' }: { userId: string; findings: ReconciliationFinding[]; onChanged: () => void; inicial?: Filtro }) {
  const [filtro, setFiltro] = useState<Filtro>(inicial);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const disputes = useResource<{ data: QueueDispute[] }>('/admin/disputes', userId);
  const identities = useResource<{ data: IdentityVerification[] }>('/admin/identity-verifications', userId);
  const payouts = useResource<{ data: Payout[] }>('/admin/payouts?limit=100', userId);
  const now = new Date();
  const rows = filaDeTrabalho({
    disputes: disputes.data?.data ?? [],
    identities: identities.data?.data ?? [],
    payouts: payouts.data?.data ?? [],
    findings,
  });
  const visible = rows.filter(row => filtro === 'Todos'
    || (filtro === 'Disputas' && row.kind === 'dispute')
    || (filtro === 'Identidade' && row.kind === 'identity')
    || (filtro === 'Levantamentos' && row.kind === 'payout')
    || (filtro === 'Divergências' && row.kind === 'finding'));
  /**
   * **Nenhum caso abre sozinho.** Escolher o primeiro da fila por comodidade
   * faria com que abrir a consola lesse a conversa da disputa mais antiga — e
   * cada leitura escreve na auditoria (RN-064). Quem entra numa conversa alheia
   * é uma pessoa que decidiu entrar.
   */
  const selected = visible.find(row => row.id === selectedId) ?? null;
  const evidence = useResource<DealDetail>(selected?.selection.kind === 'dispute' ? `/admin/disputes/deals/${selected.selection.item.dealId}/conversation` : null, userId);
  const loading = disputes.loading || identities.loading || payouts.loading;
  const failure = disputes.error ?? identities.error ?? payouts.error;

  function escolher(id: string) {
    setSelectedId(id);
    setReason('');
    setReference('');
    setError('');
  }
  async function confirm() {
    if (!action || busy) return;
    setBusy(true);
    setError('');
    try {
      await api(action.path, { method: 'POST', actorUserId: userId, body: action.body });
      setAction(null);
      setSelectedId(null);
      disputes.retry();
      identities.retry();
      payouts.retry();
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível confirmar a decisão.');
      setAction(null);
    } finally {
      setBusy(false);
    }
  }

  return <section className="w6-work">
    <div className="w6-filters" role="group" aria-label="Filtrar a fila">{FILTROS.map(value => <Chip key={value} selected={value === filtro} onClick={() => { setFiltro(value); setSelectedId(null); }}>{value}</Chip>)}</div>
    <div className="w6-layout">
      <div className="w6-table" role="table" aria-label="Fila de trabalho">
        <div className="w6-table-head" role="row"><span role="columnheader">Caso</span><span role="columnheader">Assunto</span><span role="columnheader">Partes</span><span role="columnheader">Valor</span><span role="columnheader">Aberto há</span></div>
        {loading ? <ACarregar /> : failure ? <LoadError message={failure} retry={() => { disputes.retry(); identities.retry(); payouts.retry(); }} /> : visible.length ? visible.map(row => <button key={row.id} type="button" onClick={() => escolher(row.id)} role="row" aria-current={selected?.id === row.id ? 'true' : undefined} className={`w6-table-row${selected?.id === row.id ? ' is-selected' : ''}`}>
          <span className="w6-cell-case algarismos" role="cell">{row.caso}<small>{NOME_DO_TIPO[row.kind]}</small></span>
          <span className="w6-cell-subject" role="cell"><b>{row.assunto}</b><small>{row.nota}</small></span>
          <span className="w6-cell-parties" role="cell">{row.quem}</span>
          <span className="w6-cell-amount algarismos" role="cell">{row.valor ?? '—'}</span>
          <span className={`w6-cell-age algarismos${row.urgente ? ' is-urgent' : ''}`} role="cell">{idadeDoCaso(row.openedAt, now)}</span>
        </button>) : <Vazio titulo="Fila em dia" texto="Não há casos abertos nesta vista." />}
      </div>
      <aside className="w6-case" aria-live="polite">
        {!selected ? <p className="w6-case-empty">Escolhe um caso da fila para o analisar. Abrir uma disputa lê a conversa das duas partes, e essa leitura fica na auditoria.</p> : <>
          <header className="w6-case-head"><span className="algarismos">{selected.caso}</span><span className={selected.urgente ? 'is-urgent' : ''}>aberto há {idadeDoCaso(selected.openedAt, now)}</span></header>
          <h2 className="w6-case-title">{selected.assunto}</h2>
          <p className="w6-case-sub">{NOME_DO_TIPO[selected.kind]} · {new Date(selected.openedAt).toLocaleString('pt-AO')}</p>

          {selected.selection.kind === 'dispute' ? <DisputeCase dispute={selected.selection.item} evidence={evidence} reason={reason} onReason={setReason} onDecide={setAction} /> : null}
          {selected.selection.kind === 'identity' ? <IdentityCase item={selected.selection.item} reason={reason} onReason={setReason} onDecide={setAction} /> : null}
          {selected.selection.kind === 'payout' ? <PayoutCase item={selected.selection.item} reason={reason} onReason={setReason} reference={reference} onReference={setReference} onDecide={setAction} /> : null}
          {selected.selection.kind === 'finding' ? <FindingCase item={selected.selection.item} reason={reason} onReason={setReason} onDecide={setAction} /> : null}
          {error && <p role="alert" className="w6-case-error">{error}</p>}
        </>}
      </aside>
    </div>
    {action && <ConfirmSheet title={action.title} confirmLabel="Confirmar decisão" cancelLabel="Voltar à análise" busy={busy} onCancel={() => setAction(null)} onConfirm={() => void confirm()}><p>{action.consequence}</p>{reason.trim() && <p className="mt-3 whitespace-pre-wrap rounded-2xl bg-wash p-3">{reason.trim()}</p>}</ConfirmSheet>}
  </section>;
}

/**
 * O caso de disputa: os dois lados pelas suas próprias palavras, os registos, e
 * as duas saídas que existem.
 *
 * «O que cada lado diz» não é citação inventada: o briefing é o que o comprador
 * escreveu ao pedir, a nota da última entrega é o que o criador escreveu ao
 * entregar, e a razão é de quem abriu a disputa. Não há terceira saída — pedir
 * outra entrega sem custo é uma transição que o SDD §5 não tem.
 */
function DisputeCase({ dispute, evidence, reason, onReason, onDecide }: {
  dispute: QueueDispute;
  evidence: ReturnType<typeof useResource<DealDetail>>;
  reason: string;
  onReason: (value: string) => void;
  onDecide: (action: Action) => void;
}) {
  const deal = evidence.data;
  return <>
    <section className="w6-sides">
      <h3>O que cada lado diz</h3>
      <article><i aria-hidden="true">!</i><div><b>Razão da disputa</b><p>{dispute.reason}</p></div></article>
      {evidence.loading ? <ACarregar /> : evidence.error ? <LoadError message={evidence.error} retry={evidence.retry} /> : deal ? <>
        {deal.brief && <article><i aria-hidden="true">C</i><div><b>Quem comprou pediu</b><p>{deal.brief}</p></div></article>}
        {deal.deliveries.length > 0 && <article><i aria-hidden="true">E</i><div><b>Quem entregou escreveu</b><p>{deal.deliveries[deal.deliveries.length - 1].note}</p></div></article>}
      </> : null}
    </section>
    {deal && <>
      <section className="w6-records">
        <h3>O que os registos mostram</h3>
        <ul>{registosDaDisputa(deal, dispute).map(linha => <li key={linha}><Icon name="check" className="size-[13px]" /><span>{linha}</span></li>)}</ul>
        <p className="w6-records-note">Esta leitura da conversa ficou na auditoria (RN-064).</p>
      </section>
      <section className="w6-decide">
        <h3>Decidir</h3>
        <label>Fundamentação da decisão<textarea aria-label="Fundamentação da decisão" rows={3} maxLength={2000} value={reason} onChange={event => onReason(event.target.value)} className="v4-field" /></label>
        <button type="button" disabled={!reason.trim()} className="w6-decide-release" onClick={() => onDecide({ title: 'Decidir a favor do criador?', path: `/admin/disputes/${dispute.id}/resolve`, body: { resolution: 'CREATOR', note: reason.trim() }, consequence: 'Encerra a disputa e liberta o valor retido para o criador. Esta decisão tem efeito financeiro.' })}><span>Liberta ao criador</span><b className="algarismos">{formatMoney(deal.creatorNet)}</b></button>
        <button type="button" disabled={!reason.trim()} className="w6-decide-refund" onClick={() => onDecide({ title: 'Decidir a favor do cliente?', path: `/admin/disputes/${dispute.id}/resolve`, body: { resolution: 'BUYER', note: reason.trim() }, consequence: 'Encerra a disputa e devolve ao comprador tudo o que ele pagou.' })}><span>Devolve ao comprador</span><b className="algarismos">{formatMoney(deal.amount)}</b></button>
        <p className="w6-decide-note">Qualquer decisão é escrita às duas partes com a razão. Não há devolução parcial em nenhum fluxo.</p>
      </section>
    </>}
  </>;
}

/** As linhas de registo, todas com data e todas verificáveis no `Deal`. */
export function registosDaDisputa(deal: DealDetail, dispute: Dispute): string[] {
  const linhas: string[] = [];
  linhas.push(`Pedido criado a ${new Date(deal.createdAt).toLocaleString('pt-AO')} · ${formatMoney(deal.amount)} pagos pelo comprador`);
  const last = deal.deliveries[deal.deliveries.length - 1];
  if (last && deal.dueAt) {
    const margem = Math.round((Date.parse(deal.dueAt) - Date.parse(last.submittedAt)) / 3600000);
    linhas.push(margem >= 0
      ? `Entrega ${last.version} dentro do prazo, com ${margem} h de margem`
      : `Entrega ${last.version} ${Math.abs(margem)} h depois do prazo`);
  } else if (last) {
    linhas.push(`Entrega ${last.version} submetida a ${new Date(last.submittedAt).toLocaleString('pt-AO')}`);
  } else {
    linhas.push('Sem entrega submetida');
  }
  linhas.push(`Alterações usadas: ${deal.revisionCount} de ${deal.offer.revisionsIncluded} incluídas na oferta`);
  linhas.push(`Disputa aberta a ${new Date(dispute.openedAt).toLocaleString('pt-AO')} · dinheiro ${estadoVisual(deal.status, deal.escrowStatus).retido}`);
  return linhas;
}

function IdentityCase({ item, reason, onReason, onDecide }: { item: IdentityVerification; reason: string; onReason: (value: string) => void; onDecide: (action: Action) => void }) {
  return <>
    <section className="w6-records">
      <h3>O que foi submetido</h3>
      <ul><li><Icon name="user" className="size-[13px]" /><span>{item.fullName}</span></li><li><Icon name="shield" className="size-[13px]" /><span>{item.documentType} · {item.documentNumber}</span></li><li><Icon name="clock" className="size-[13px]" /><span>Submetido a {new Date(item.submittedAt).toLocaleString('pt-AO')}</span></li></ul>
      <p className="w6-records-note">O número vem mascarado do servidor e não há fotografias do documento disponíveis para consulta.</p>
    </section>
    <section className="w6-decide">
      <h3>Decidir</h3>
      <label>Motivo da rejeição<textarea aria-label="Motivo da rejeição" maxLength={2000} rows={3} value={reason} onChange={event => onReason(event.target.value)} className="v4-field" /></label>
      <Botao bloco onClick={() => onDecide({ title: 'Aprovar identidade?', path: `/admin/identity-verifications/${item.id}/approve`, consequence: 'A identidade fica aprovada e o nível de verificação do titular sobe. Confirma apenas depois de validares as evidências disponíveis.' })}>Aprovar identidade</Botao>
      <Botao bloco variante="secundario" disabled={!reason.trim()} onClick={() => onDecide({ title: 'Rejeitar identidade?', path: `/admin/identity-verifications/${item.id}/reject`, body: { reason: reason.trim() }, consequence: 'A rejeição e o motivo ficam registados e visíveis para o titular.' })}>Rejeitar com motivo</Botao>
    </section>
  </>;
}

function PayoutCase({ item, reason, onReason, reference, onReference, onDecide }: { item: Payout; reason: string; onReason: (value: string) => void; reference: string; onReference: (value: string) => void; onDecide: (action: Action) => void }) {
  return <>
    <section className="w6-records">
      <h3>O que sai da plataforma</h3>
      <ul><li><Icon name="wallet" className="size-[13px]" /><span>Líquido a enviar: {formatMoney(item.net)}</span></li><li><Icon name="tag" className="size-[13px]" /><span>Pedido de {formatMoney(item.amount)} · taxa {formatMoney(item.fee)}</span></li><li><Icon name="phone" className="size-[13px]" /><span>{item.method === 'MULTICAIXA_EXPRESS' ? 'MULTICAIXA Express' : 'Transferência bancária'} · {item.destination}</span></li><li><Icon name="clock" className="size-[13px]" /><span>Pedido a {new Date(item.requestedAt).toLocaleString('pt-AO')} · {ESTADO_DO_LEVANTAMENTO[item.status]}</span></li></ul>
      <p className="w6-records-note">O destino chega mascarado. A ordem ao parceiro é dada fora da NaDM e confirmada aqui por uma pessoa.</p>
    </section>
    <section className="w6-decide">
      <h3>Decidir</h3>
      {item.status === 'REQUESTED' && <Botao bloco onClick={() => onDecide({ title: 'Aprovar levantamento?', path: `/admin/payouts/${item.id}/approve`, consequence: 'Autoriza o processamento; ainda não marca o dinheiro como enviado.' })}>Aprovar</Botao>}
      {item.status === 'APPROVED' && <><label>Referência do fornecedor<input aria-label="Referência do fornecedor" value={reference} maxLength={120} onChange={event => onReference(event.target.value)} className="v4-field" /></label><Botao bloco disabled={!reference.trim()} onClick={() => onDecide({ title: 'Iniciar processamento?', path: `/admin/payouts/${item.id}/processing`, body: { providerReference: reference.trim() }, consequence: `Ficará em processamento com a referência ${reference.trim()}.` })}>Marcar em processamento</Botao></>}
      {item.status === 'PROCESSING' && <Botao bloco onClick={() => onDecide({ title: 'Confirmar dinheiro enviado?', path: `/admin/payouts/${item.id}/settle`, consequence: 'Marca o levantamento como pago e regista a saída. Confirma apenas com comprovativo do fornecedor.' })}>Confirmar como pago</Botao>}
      <label>Motivo de falha<textarea aria-label="Motivo de falha" maxLength={2000} rows={3} value={reason} onChange={event => onReason(event.target.value)} className="v4-field" /></label>
      <Botao bloco variante="secundario" disabled={!reason.trim()} onClick={() => onDecide({ title: 'Registar falha?', path: `/admin/payouts/${item.id}/fail`, body: { reason: reason.trim() }, consequence: 'O servidor regista a falha e repõe o valor segundo o estado do levantamento.' })}>Marcar como falhado</Botao>
    </section>
  </>;
}

/**
 * A divergência. **Fechar não corrige nada** (SDD §11.5): escreve-se o que foi
 * feito, ou aceita-se com a razão. E *resolvida* não é o mesmo que *aceite*.
 */
function FindingCase({ item, reason, onReason, onDecide }: { item: ReconciliationFinding; reason: string; onReason: (value: string) => void; onDecide: (action: Action) => void }) {
  return <>
    <section className="w6-records">
      <h3>O que o cruzamento encontrou</h3>
      <ul><li><Icon name="shield" className="size-[13px]" /><span>{item.detail}</span></li><li><Icon name="tag" className="size-[13px]" /><span>{item.subjectType} · {item.subjectId.slice(0, 12)}</span></li><li><Icon name="clock" className="size-[13px]" /><span>Detectada a {new Date(item.detectedAt).toLocaleString('pt-AO')} · {item.severity === 'CRITICAL' ? 'crítica' : 'aviso'}</span></li></ul>
      <p className="w6-records-note">A reconciliação detecta e regista. Fechar o caso não altera nenhum valor.</p>
    </section>
    <section className="w6-decide">
      <h3>Fechar</h3>
      <label>O que foi feito, ou porque fica assim<textarea aria-label="O que foi feito, ou porque fica assim" maxLength={2000} rows={3} value={reason} onChange={event => onReason(event.target.value)} className="v4-field" /></label>
      <Botao bloco disabled={!reason.trim()} onClick={() => onDecide({ title: 'Marcar como corrigida?', path: `/admin/reconciliation/${item.id}/close`, body: { outcome: 'RESOLVED', note: reason.trim() }, consequence: 'Fica registado que alguém corrigiu a causa. Os valores não são alterados por este fecho.' })}>Marcar como corrigida</Botao>
      <Botao bloco variante="secundario" disabled={!reason.trim()} onClick={() => onDecide({ title: 'Aceitar a divergência?', path: `/admin/reconciliation/${item.id}/close`, body: { outcome: 'ACCEPTED', note: reason.trim() }, consequence: 'Fica registado que a divergência é conhecida e aceite como está.' })}>Aceitar como está</Botao>
    </section>
  </>;
}

/** O bloco «Turno» da coluna da consola. Só números que a operação mede. */
export function AdminShift({ userId, fila, divergencias }: { userId: string; fila: number; divergencias: number }) {
  const audit = useResource<{ data: AuditEntry[] }>('/admin/audit?limit=200', userId);
  const decided = audit.data ? decididosHoje(audit.data.data, new Date()) : null;
  return <div className="w6-shift">
    <span className="w6-shift-label">Turno</span>
    <div><span>Decididos hoje</span><b className="algarismos">{decided === null ? '—' : decided}</b></div>
    <div><span>Em fila</span><b className="algarismos">{fila}</b></div>
    <div><span>Divergências</span><b className={`algarismos${divergencias ? ' is-urgent' : ''}`}>{divergencias}</b></div>
  </div>;
}
