import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DealDetail } from '@/lib/api';
import { CounterOfferPanel } from './counter-offer';

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: request }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ userId: 'buyer' }) }));
const money = (amount: string) => ({ amount, currency: 'AOA' });
const deal: DealDetail = {
  id: 'deal', reference: 'DM-1', status: 'COUNTER_OFFERED', escrowStatus: 'HELD', viewerRole: 'buyer',
  price: money('100000'), buyerFee: money('5000'), amount: money('105000'), creatorFee: money('5000'), platformFee: money('10000'), creatorNet: money('95000'),
  offer: { id: 'offer', title: 'Vídeo personalizado', kind: 'CUSTOM_SERVICE', slaHours: 24, revisionsIncluded: 1 },
  revisionCount: 0, revisionsRemaining: 1, brief: null, dueAt: null, expiresAt: null, createdAt: '2026-09-26', lastMessageAt: null, messages: [], deliveries: [],
  counterOffers: [{ id: 'counter', price: money('120000'), slaHours: 48, message: 'Preciso de mais tempo.', status: 'PENDING', createdAt: '2026-09-26', expiresAt: '2026-09-28' }],
};
beforeEach(() => {
  request.mockReset(); localStorage.clear();
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
});
describe('contraproposta · confirmação financeira', () => {
  it('não aceita nem cobra ao abrir ou antes da confirmação explícita', async () => {
    request.mockResolvedValue({ topUp: money('21000') });
    render(<CounterOfferPanel deal={deal} reload={vi.fn()} />);
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Aceitar novas condições' }));
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Aceitar' }));
    await screen.findByText('210 Kz');
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toBe('/deals/deal/counter-offers/accept');
    expect(screen.getByRole('button', { name: 'Pagar diferença' })).toBeDisabled();
  });
  it('explica que recusar cancela e só envia após confirmar', async () => {
    const reload = vi.fn(); request.mockResolvedValue({});
    render(<CounterOfferPanel deal={deal} reload={reload} />);
    fireEvent.click(screen.getByRole('button', { name: 'Recusar e cancelar pedido' }));
    expect(request).not.toHaveBeenCalled();
    expect(screen.getByText(/Não mantém a oferta original/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Recusar e cancelar' }));
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(request.mock.calls[0][0]).toBe('/deals/deal/counter-offers/decline');
  });
  it('não envia preço inválido ou uma proposta sem alterações', () => {
    render(<CounterOfferPanel deal={{ ...deal, status: 'PROPOSED', viewerRole: 'creator', counterOffers: [] }} reload={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Rever e enviar proposta' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Preço da contraproposta'), { target: { value: '1200,50' } });
    expect(screen.getByRole('button', { name: 'Rever e enviar proposta' })).toBeEnabled();
    fireEvent.change(screen.getByLabelText('Preço da contraproposta'), { target: { value: '-50' } });
    expect(screen.getByRole('button', { name: 'Rever e enviar proposta' })).toBeDisabled();
    expect(request).not.toHaveBeenCalled();
  });
});
