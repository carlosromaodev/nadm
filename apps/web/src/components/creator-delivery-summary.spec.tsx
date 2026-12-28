import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Deal } from '@/lib/api';
import { DeliveryTicket, DeliveryTimeline, deliveryStage } from './creator-delivery-summary';
const money = (amount: string) => ({ amount, currency: 'AOA' });
const deal: Deal = { id: 'one', reference: 'DM-1', status: 'ACCEPTED', escrowStatus: 'HELD', price: money('1800000'), buyerFee: money('90000'),
  amount: money('1890000'), platformFee: money('180000'), creatorFee: money('90000'), creatorNet: money('1710000'),
  offer: { id: 'offer', title: 'Vídeo', kind: 'CUSTOM_SERVICE', slaHours: 48, revisionsIncluded: 1 }, revisionCount: 0, revisionsRemaining: 1, brief: 'Olá!',
  createdAt: '2026-09-27T10:00:00Z', acceptedAt: '2026-09-27T10:00:00Z', dueAt: '2026-09-27T20:00:00Z', expiresAt: null, lastMessageAt: null };
const now = new Date('2026-09-27T15:00:00Z');
describe('P23 do design 6: progresso e bilhete de entrega', () => {
  it('não declara gravação ou aprovação que o servidor não comunicou', () => {
    expect(deliveryStage(deal)).toBe(1);
    expect(deliveryStage({ ...deal, status: 'IN_PROGRESS' })).toBe(2);
    expect(deliveryStage({ ...deal, status: 'DELIVERED' })).toBe(3);
    expect(deliveryStage({ ...deal, status: 'PAID', escrowStatus: 'RELEASED' })).toBe(4);
    expect(deliveryStage({ ...deal, status: 'REFUNDED', escrowStatus: 'REFUNDED' })).toBe(-1);
    render(<DeliveryTimeline deal={deal} />);
    expect(screen.getByLabelText('Progresso da entrega').querySelector('[aria-current="step"]')).toHaveTextContent('Em curso');
    expect(screen.queryByText('Gravado')).not.toBeInTheDocument();
  });
  it('mostra prazo real, valor líquido e onde está o dinheiro, sem misturar o total pago', () => {
    render(<DeliveryTicket deal={deal} now={now} />);
    expect(screen.getByText('5h 0m')).toBeInTheDocument();
    expect(screen.getByText('17 100 Kz')).toBeInTheDocument();
    expect(screen.getByText('Recebes · retido na NaDM')).toBeInTheDocument();
    expect(screen.queryByText('18 900 Kz')).not.toBeInTheDocument();
    expect(screen.getByText('48 horas')).toBeInTheDocument();
  });
  it('não inventa prazo e deixa de contar tempo de entrega quando já foi entregue', () => {
    const { rerender } = render(<DeliveryTicket deal={{ ...deal, dueAt: null }} now={now} />);
    expect(screen.getByText('Sem prazo')).toBeInTheDocument();
    rerender(<DeliveryTicket deal={{ ...deal, status: 'DELIVERED' }} now={new Date('2026-09-28T00:00:00Z')} />);
    expect(screen.getByText('Em revisão')).toBeInTheDocument(); expect(screen.queryByText('Expirou')).not.toBeInTheDocument();
  });
  it('marca o prazo vencido em perigo em vez de destacar boas notícias', () => {
    render(<DeliveryTicket deal={deal} now={new Date('2026-09-28T00:00:00Z')} />);
    expect(screen.getByText('Expirou')).toBeInTheDocument(); expect(screen.getByLabelText('Prazo e pagamento')).toHaveClass('border-danger');
  });
  it('não apresenta como recebível o valor que já foi devolvido ao cliente', () => {
    render(<DeliveryTicket deal={{ ...deal, status: 'REFUNDED', escrowStatus: 'REFUNDED' }} now={now} />);
    expect(screen.queryByText('17 100 Kz')).not.toBeInTheDocument();
    expect(screen.getByText('Não recebes este valor · devolvido ao cliente')).toBeInTheDocument();
    expect(screen.getByText('Fechado')).toBeInTheDocument();
  });
});
