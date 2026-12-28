import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuditEntry, DealDetail, Dispute, IdentityVerification, Payout, ReconciliationFinding } from '@/lib/api';
import { AdminQueue, decididosHoje, filaDeTrabalho, idadeDoCaso, registosDaDisputa } from './admin-console';

const { request, retry } = vi.hoisted(() => ({ request: vi.fn(), retry: vi.fn() }));
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), api: request }));

const money = (amount: string) => ({ amount, currency: 'AOA' });
const dispute: Dispute & { dealId: string } = {
  id: 'd1-aaaaaa-bbbb', dealId: 'deal-1', status: 'OPEN', resolution: null,
  reason: 'Entrega fora do combinado', decisionNote: null,
  openedByUserId: 'buyer', openedAt: '2026-09-22T10:00:00.000Z', decidedAt: null,
};
const identity: IdentityVerification = {
  id: 'k1-cccccc', documentType: 'BI', documentNumber: '••••1234', fullName: 'Pessoa de teste',
  status: 'PENDING', rejectionReason: null, submittedAt: '2026-09-26T10:00:00.000Z', reviewedAt: null,
};
const payout: Payout = {
  id: 'p1-dddddd', status: 'APPROVED', amount: money('10000000'), fee: money('0'), net: money('10000000'),
  method: 'MULTICAIXA_EXPRESS', destination: '+244 9•• ••• 111', failureReason: null,
  requestedAt: '2026-09-25T10:00:00.000Z', approvedAt: '2026-09-25T12:00:00.000Z', settledAt: null,
};
const finding: ReconciliationFinding = {
  id: 'r1-eeeeee', kind: 'WALLET_DIVERGENCE', severity: 'CRITICAL', status: 'OPEN',
  subjectType: 'wallet', subjectId: 'wallet-1', detail: 'A carteira não bate com o razão',
  metadata: {}, detectedAt: '2026-09-27T10:00:00.000Z', resolvedAt: null, resolutionNote: null,
};
const deal: DealDetail = {
  id: 'deal-1', reference: 'A-2481', status: 'DELIVERED', escrowStatus: 'HELD',
  price: money('1800000'), buyerFee: money('90000'), amount: money('1890000'),
  platformFee: money('180000'), creatorFee: money('90000'), creatorNet: money('1710000'),
  offer: { id: 'o1', title: 'Resposta em vídeo', kind: 'VIDEO_RESPONSE', slaHours: 72, revisionsIncluded: 1 },
  revisionCount: 1, revisionsRemaining: 0, brief: 'Um vídeo para a Madalena.',
  dueAt: '2026-09-20T20:00:00.000Z', expiresAt: null, createdAt: '2026-09-14T11:02:00.000Z',
  lastMessageAt: null, viewerRole: 'creator', messages: [],
  deliveries: [{ id: 'dl1', version: 1, note: 'O briefing dizia Madalena.', submittedAt: '2026-09-19T23:00:00.000Z', acceptedAt: null }],
};

vi.mock('@/lib/viewer-data', () => ({
  useResource: (path: string | null) => ({
    loading: false, error: null, status: null, retry,
    data: path === null ? null
      : path.includes('/admin/disputes/deals/') ? deal
      : path.includes('/admin/disputes') ? { data: [dispute] }
      : path.includes('identity-verifications') ? { data: [identity] }
      : path.includes('/admin/payouts') ? { data: [payout] }
      : path.includes('/admin/audit') ? { data: [] as AuditEntry[] }
      : { data: [] },
  }),
}));

beforeEach(() => {
  request.mockReset();
  request.mockResolvedValue({});
  retry.mockClear();
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});

describe('W6 · a fila de trabalho', () => {
  it('junta os quatro tipos de caso e ordena por antiguidade', () => {
    const rows = filaDeTrabalho({ disputes: [dispute], identities: [identity], payouts: [payout], findings: [finding] });
    expect(rows.map(row => row.kind)).toEqual(['dispute', 'payout', 'identity', 'finding']);
    expect(rows[0].caso).toBe('#D-d1-aaa');
  });
  it('deixa de fora o que já foi decidido', () => {
    const rows = filaDeTrabalho({
      disputes: [], identities: [{ ...identity, status: 'APPROVED' }],
      payouts: [{ ...payout, status: 'PAID' }], findings: [{ ...finding, status: 'RESOLVED' }],
    });
    expect(rows).toHaveLength(0);
  });
  it('a idade do caso mede o tempo real, sem inventar prazo de serviço', () => {
    const now = new Date('2026-09-27T12:00:00.000Z');
    expect(idadeDoCaso('2026-09-27T11:30:00.000Z', now)).toBe('30 min');
    expect(idadeDoCaso('2026-09-27T04:00:00.000Z', now)).toBe('8 h');
    expect(idadeDoCaso('2026-09-22T12:00:00.000Z', now)).toBe('5 d');
  });
  it('só o valor que a listagem devolve aparece; o resto fica a traço', () => {
    const rows = filaDeTrabalho({ disputes: [dispute], identities: [], payouts: [payout], findings: [] });
    expect(rows.find(row => row.kind === 'payout')?.valor).toBe('100\u00a0000 Kz');
    expect(rows.find(row => row.kind === 'dispute')?.valor).toBeNull();
  });
});

describe('W6 · decisões', () => {
  it('a disputa mostra os dois lados pelas palavras de cada um', () => {
    render(<AdminQueue userId="admin" findings={[]} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Disputas' }));
    fireEvent.click(screen.getByRole('row', { name: /Entrega fora do combinado/ }));
    expect(screen.getByText('Um vídeo para a Madalena.')).toBeInTheDocument();
    expect(screen.getByText('O briefing dizia Madalena.')).toBeInTheDocument();
  });
  it('libertar ou devolver exige fundamentação escrita e confirmação final', async () => {
    render(<AdminQueue userId="admin" findings={[]} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Disputas' }));
    fireEvent.click(screen.getByRole('row', { name: /Entrega fora do combinado/ }));
    expect(screen.getByRole('button', { name: /Liberta ao criador/ })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Fundamentação da decisão'), { target: { value: 'O briefing escrito dizia Madalena.' } });
    fireEvent.click(screen.getByRole('button', { name: /Liberta ao criador/ }));
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar decisão' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith(`/admin/disputes/${dispute.id}/resolve`, expect.objectContaining({ body: { resolution: 'CREATOR', note: 'O briefing escrito dizia Madalena.' } })));
  });
  it('os dois botões mostram valores diferentes: líquido ao criador, total ao comprador', () => {
    render(<AdminQueue userId="admin" findings={[]} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Disputas' }));
    fireEvent.click(screen.getByRole('row', { name: /Entrega fora do combinado/ }));
    expect(screen.getByRole('button', { name: /Liberta ao criador/ })).toHaveTextContent('17 100 Kz');
    expect(screen.getByRole('button', { name: /Devolve ao comprador/ })).toHaveTextContent('18 900 Kz');
  });
  it('rejeitar identidade exige motivo e uma confirmação final', async () => {
    render(<AdminQueue userId="admin" findings={[]} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Identidade' }));
    fireEvent.click(screen.getByRole('row', { name: /BI por verificar/ }));
    expect(screen.getByRole('button', { name: 'Rejeitar com motivo' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Motivo da rejeição'), { target: { value: 'Documento não legível' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rejeitar com motivo' }));
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar decisão' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith(`/admin/identity-verifications/${identity.id}/reject`, expect.objectContaining({ body: { reason: 'Documento não legível' } })));
  });
  it('processamento de levantamento exige referência e confirmação', async () => {
    render(<AdminQueue userId="admin" findings={[]} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Levantamentos' }));
    fireEvent.click(screen.getByRole('row', { name: /Aprovado/ }));
    expect(screen.getByRole('button', { name: 'Marcar em processamento' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Referência do fornecedor'), { target: { value: 'BANK-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Marcar em processamento' }));
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar decisão' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith(`/admin/payouts/${payout.id}/processing`, expect.objectContaining({ body: { providerReference: 'BANK-123' } })));
  });
  it('voltar à análise não grava a decisão', () => {
    render(<AdminQueue userId="admin" findings={[]} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Identidade' }));
    fireEvent.click(screen.getByRole('row', { name: /BI por verificar/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Aprovar identidade' }));
    fireEvent.click(screen.getByRole('button', { name: 'Voltar à análise' }));
    expect(screen.getByRole('button', { name: 'Aprovar identidade' })).toBeInTheDocument();
    expect(request).not.toHaveBeenCalled();
  });
  it('fechar uma divergência distingue corrigida de aceite, e ambas pedem o que foi feito', async () => {
    render(<AdminQueue userId="admin" findings={[finding]} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Divergências' }));
    fireEvent.click(screen.getByRole('row', { name: /Carteira não bate/ }));
    expect(screen.getByRole('button', { name: 'Marcar como corrigida' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('O que foi feito, ou porque fica assim'), { target: { value: 'Reposta a projecção a partir do razão.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aceitar como está' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar decisão' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith(`/admin/reconciliation/${finding.id}/close`, expect.objectContaining({ body: { outcome: 'ACCEPTED', note: 'Reposta a projecção a partir do razão.' } })));
  });
});

describe('W6 · a conversa auditada', () => {
  it('nenhum caso abre sozinho: entrar na consola não lê a conversa de ninguém', () => {
    render(<AdminQueue userId="admin" findings={[]} onChanged={vi.fn()} />);
    expect(screen.getByText(/Escolhe um caso da fila/)).toBeInTheDocument();
    expect(screen.queryByText('Um vídeo para a Madalena.')).not.toBeInTheDocument();
  });
  it('a conversa só aparece depois de a disputa ser aberta por uma pessoa', () => {
    render(<AdminQueue userId="admin" findings={[]} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole('row', { name: /Entrega fora do combinado/ }));
    expect(screen.getByText('Um vídeo para a Madalena.')).toBeInTheDocument();
  });
});

describe('W6 · registos e turno', () => {
  it('as linhas de registo vêm do pedido, com a margem do prazo calculada', () => {
    const linhas = registosDaDisputa(deal, dispute);
    expect(linhas[0]).toContain('18\u00a0900 Kz');
    expect(linhas[1]).toBe('Entrega 1 dentro do prazo, com 21 h de margem');
    expect(linhas[2]).toBe('Alterações usadas: 1 de 1 incluídas na oferta');
    expect(linhas[3]).toContain('retido até aprovares');
  });
  it('uma entrega depois do prazo é dita como tal', () => {
    const linhas = registosDaDisputa({ ...deal, deliveries: [{ ...deal.deliveries[0], submittedAt: '2026-09-21T20:00:00.000Z' }] }, dispute);
    expect(linhas[1]).toBe('Entrega 1 24 h depois do prazo');
  });
  it('o turno conta decisões auditadas de hoje, não actividade do produto', () => {
    const now = new Date('2026-09-27T18:00:00.000Z');
    const entry = (action: string, createdAt: string): AuditEntry => ({ id: action + createdAt, actorUserId: 'admin', actorKind: 'ADMIN', action, subjectType: 'deal', subjectId: 'x', metadata: null, createdAt });
    expect(decididosHoje([
      entry('dispute.resolved', '2026-09-27T09:00:00.000Z'),
      entry('payout.paid', '2026-09-27T10:00:00.000Z'),
      entry('deal.created', '2026-09-27T11:00:00.000Z'),
      entry('dispute.resolved', '2026-09-26T09:00:00.000Z'),
    ], now)).toBe(2);
  });
});
