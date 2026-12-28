import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuditEntry, PlatformMetrics, ReconciliationFinding } from '@/lib/api';
import type { ViewerProfile } from '@/lib/viewer-data';
import { AdminCarteiras, AdminContas, AdminCriadores, AdminEquipa, AdminVisao, filtraAuditoria } from './admin-screens';

const { request, retry } = vi.hoisted(() => ({ request: vi.fn(), retry: vi.fn() }));
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), api: request }));
vi.mock('next/link', () => ({ default: ({ children, ...props }: { children: React.ReactNode }) => <a {...props}>{children}</a> }));
vi.mock('@/lib/viewer-data', async (original) => ({
  ...(await original<typeof import('@/lib/viewer-data')>()),
  useResource: () => ({ loading: false, error: null, status: null, retry, data: { data: [] } }),
}));

const metrics: PlatformMetrics = {
  negocio: { dealsCriados: 200, dealsAceites: 150, dealsConcluidos: 100, dealsDisputados: 10 },
  dinheiro: { retidoMinor: '142000000', libertadoMinor: '981500000', devolvidoMinor: '18900000' },
  integridade: { divergenciasAbertas: 1, eventosPorProcessar: 0, intencoesPresas: 2 },
  filas: { disputasAbertas: 3, levantamentosPorDecidir: 1, identidadesPorDecidir: 4 },
};
const finding: ReconciliationFinding = {
  id: 'f1', kind: 'WALLET_DIVERGENCE', severity: 'CRITICAL', status: 'OPEN', subjectType: 'wallet',
  subjectId: 'wallet-1', detail: 'A projecção não bate com o razão.', metadata: {},
  detectedAt: '2026-10-06T09:00:00.000Z', resolvedAt: null, resolutionNote: null,
};
const perfil = (over: Partial<ViewerProfile> = {}): ViewerProfile => ({
  id: 'p1', handle: 'nayara', displayName: 'Nayara Kiala', bio: 'Beleza em Luanda.', avatarUrl: null,
  availabilityStatus: 'AVAILABLE', offers: [], category: 'Beleza', location: 'Luanda',
  responseTimeHours: 2, completedDeals: 84, verified: true, ...over,
} as ViewerProfile);

beforeEach(() => { request.mockReset(); request.mockResolvedValue({}); retry.mockClear();
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});

describe('consola · visão geral', () => {
  it('cada número abre a área onde se resolve', () => {
    const abrir = vi.fn();
    render(<AdminVisao metrics={metrics} findings={[finding]} onAbrir={abrir} />);
    fireEvent.click(screen.getByRole('button', { name: /Disputas abertas/ }));
    expect(abrir).toHaveBeenCalledWith('disputas');
  });
  it('o dinheiro vem do razão em cêntimos, sem vírgula flutuante', () => {
    render(<AdminVisao metrics={metrics} findings={[]} onAbrir={vi.fn()} />);
    expect(screen.getByText('1 420 000 Kz')).toBeInTheDocument();
    expect(screen.getByText('9 815 000 Kz')).toBeInTheDocument();
  });
  it('diz que a reconciliação não corrige nada', () => {
    render(<AdminVisao metrics={metrics} findings={[]} onAbrir={vi.fn()} />);
    expect(screen.getByText(/Não corrige nada/)).toBeInTheDocument();
  });
});

describe('consola · carteiras', () => {
  it('declara que alterar saldo não existe', () => {
    render(<AdminCarteiras findings={[finding]} />);
    expect(screen.getByText(/Não existe «alterar saldo»/)).toBeInTheDocument();
  });
  it('lista a divergência detectada sem oferecer correcção automática', () => {
    render(<AdminCarteiras findings={[finding]} />);
    expect(screen.getByText('Carteira não bate com o razão')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /corrigir/i })).not.toBeInTheDocument();
  });
});

describe('consola · criadores', () => {
  it('conta o que a listagem pública dá, sem inventar audiência', () => {
    render(<AdminCriadores perfis={[perfil(), perfil({ id: 'p2', handle: 'edu', displayName: 'Edú Nzinga', availabilityStatus: 'PAUSED', verified: false })]} />);
    expect(screen.getByText('Perfis publicados').nextSibling).toHaveTextContent('2');
    expect(screen.getByText('A aceitar pedidos').nextSibling).toHaveTextContent('1');
    expect(screen.getByText('Verificados').nextSibling).toHaveTextContent('1');
  });
});

describe('consola · suspender e repor', () => {
  it('exige um identificador de conta válido e um motivo', () => {
    render(<AdminContas userId="admin" onChanged={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Suspender conta' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Identificador da conta'), { target: { value: 'nao-e-um-uuid' } });
    fireEvent.change(screen.getByLabelText('Motivo, que fica no registo'), { target: { value: 'Três denúncias confirmadas.' } });
    expect(screen.getByRole('button', { name: 'Suspender conta' })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('não é um identificador de conta válido');
  });
  it('suspender passa pela confirmação e envia o motivo', async () => {
    render(<AdminContas userId="admin" onChanged={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Identificador da conta'), { target: { value: '11111111-1111-4111-8111-111111111111' } });
    fireEvent.change(screen.getByLabelText('Motivo, que fica no registo'), { target: { value: 'Três denúncias confirmadas.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Suspender conta' }));
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar decisão' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith('/admin/users/11111111-1111-4111-8111-111111111111/suspend', expect.objectContaining({ body: { reason: 'Três denúncias confirmadas.' } })));
  });
  it('repor usa nota em vez de motivo, como o servidor pede', async () => {
    render(<AdminContas userId="admin" onChanged={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Identificador da conta'), { target: { value: '11111111-1111-4111-8111-111111111111' } });
    fireEvent.change(screen.getByLabelText('Motivo, que fica no registo'), { target: { value: 'Recurso aceite.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Repor conta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar decisão' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith('/admin/users/11111111-1111-4111-8111-111111111111/reinstate', expect.objectContaining({ body: { note: 'Recurso aceite.' } })));
  });
});

describe('consola · auditoria', () => {
  const entry = (action: string): AuditEntry => ({ id: action, actorUserId: 'a', actorKind: 'ADMIN', action, subjectType: 'deal', subjectId: 'x', metadata: null, createdAt: '2026-10-06T09:00:00.000Z' });
  it('cada filtro deixa passar só a sua família de acções', () => {
    const todas = [entry('dispute.resolved'), entry('payout.paid'), entry('identity.approved'), entry('admin.conversation_read'), entry('user.suspended'), entry('deal.created')];
    expect(filtraAuditoria(todas, 'Tudo')).toHaveLength(6);
    expect(filtraAuditoria(todas, 'Disputas').map(e => e.action)).toEqual(['dispute.resolved']);
    expect(filtraAuditoria(todas, 'Conversas').map(e => e.action)).toEqual(['admin.conversation_read']);
    expect(filtraAuditoria(todas, 'Contas').map(e => e.action)).toEqual(['user.suspended']);
  });
});

describe('consola · equipa e papéis', () => {
  it('diz qual é o papel que o servidor impõe hoje', () => {
    render(<AdminEquipa />);
    expect(screen.getByText(/RolesGuard/)).toBeInTheDocument();
    expect(screen.getByText(/403/)).toBeInTheDocument();
  });
  it('apresenta os nove papéis do desenho como especificação, não como configuração', () => {
    render(<AdminEquipa />);
    expect(screen.getByText(/Especificação, não configuração/)).toBeInTheDocument();
    expect(screen.getByText('Trust & Safety')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /guardar/i })).not.toBeInTheDocument();
  });
});
