import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Deal, WalletEntry } from '@/lib/api';
import { StudioHeldCard, StudioLinkCard, StudioMonthCard, StudioQueueTable, StudioRiskCard, tipoDaOferta } from './studio-desktop';

vi.mock('next/link', () => ({ default: ({ children, ...props }: { children: React.ReactNode }) => <a {...props}>{children}</a> }));

const money = (amount: string) => ({ amount, currency: 'AOA' });
const base: Deal = {
  id: 'deal-1', reference: 'DM-77', status: 'ACCEPTED', escrowStatus: 'HELD',
  price: money('1800000'), buyerFee: money('90000'), amount: money('1890000'),
  platformFee: money('180000'), creatorFee: money('90000'), creatorNet: money('1710000'),
  offer: { id: 'offer', title: 'Resposta em vídeo personalizada', kind: 'VIDEO_RESPONSE', slaHours: 48, revisionsIncluded: 1 },
  revisionCount: 0, revisionsRemaining: 1, brief: null,
  createdAt: '2026-09-27T08:00:00.000Z', acceptedAt: '2026-09-27T08:00:00.000Z',
  dueAt: '2026-09-27T20:00:00.000Z', expiresAt: null, lastMessageAt: null,
  counterparty: { displayName: 'Hélder Mendes' },
};
const now = new Date('2026-09-27T14:00:00.000Z');

describe('W2 · fila em tabela', () => {
  it('mostra o que o criador recebe, não o que o comprador paga', () => {
    render(<StudioQueueTable deals={[base]} />);
    expect(screen.getByText('17 100 Kz')).toBeInTheDocument();
    expect(screen.queryByText('18 900 Kz')).not.toBeInTheDocument();
  });
  it('a linha é a ligação ao pedido, com nome acessível', () => {
    render(<StudioQueueTable deals={[base]} />);
    const row = screen.getByRole('row', { name: /Hélder Mendes/ });
    expect(row).toHaveAttribute('href', '/deals/deal-1');
  });
  it('sem contraparte identificada usa a referência em vez de inventar uma pessoa', () => {
    render(<StudioQueueTable deals={[{ ...base, counterparty: null }]} />);
    expect(screen.getByText('DM-77')).toBeInTheDocument();
  });
  it('o tipo vem do género da oferta, com o título como recurso', () => {
    expect(tipoDaOferta('VIDEO_RESPONSE', 'Qualquer coisa')).toBe('Resposta em vídeo');
    expect(tipoDaOferta('ALGO_NOVO', 'Pacote de verão')).toBe('Pacote de verão');
  });
});

describe('W2 · se não responderes hoje', () => {
  it('soma o que volta ao comprador, não o líquido do criador', () => {
    render(<StudioRiskCard deals={[base]} now={now} />);
    expect(screen.getByText('18 900 Kz')).toBeInTheDocument();
  });
  it('não aparece quando nenhum prazo vence hoje', () => {
    const { container } = render(<StudioRiskCard deals={[{ ...base, dueAt: '2026-10-04T20:00:00.000Z' }]} now={now} />);
    expect(container).toBeEmptyDOMElement();
  });
  it('nomeia quem está à espera, sem telefone nem identificador', () => {
    render(<StudioRiskCard deals={[base, { ...base, id: 'deal-2', counterparty: { displayName: 'Joana Teixeira' } }]} now={now} />);
    expect(screen.getByText(/Hélder e Joana/)).toBeInTheDocument();
  });
});

describe('W2 · o teu link', () => {
  it('mostra o endereço público e diz que visitas não são contadas', () => {
    render(<StudioLinkCard handle="nayara" deals={[base]} now={now} />);
    expect(screen.getByText('nadm.ao/nayara')).toBeInTheDocument();
    expect(screen.getByText(/Visitas ao perfil ainda não são contadas/)).toBeInTheDocument();
  });
  it('conta os pedidos do mês e os que já foram pagos', () => {
    render(<StudioLinkCard handle="nayara" deals={[base, { ...base, id: 'd2', escrowStatus: 'RELEASED' }]} now={now} />);
    expect(screen.getByText('pedidos este mês').previousSibling).toHaveTextContent('2');
    expect(screen.getByText('já pagos').previousSibling).toHaveTextContent('1');
  });
});

describe('W2 · cartões de dinheiro', () => {
  it('o retido conta só os trabalhos com escrow retido', () => {
    render(<StudioHeldCard reserved={money('3923500')} deals={[base, { ...base, id: 'd2', escrowStatus: 'RELEASED' }]} now={now} />);
    expect(screen.getByText('39 235 Kz')).toBeInTheDocument();
    expect(screen.getByText('1 trabalho em curso')).toBeInTheDocument();
  });
  it('as barras do mês saem dos créditos do razão, em proporções inteiras', () => {
    const entries: WalletEntry[] = [
      { id: 'e1', description: 'Trabalho concluído', kind: 'DEAL_RELEASE', account: 'AVAILABLE', direction: 'CREDIT', amount: money('1000000'), dealId: null, occurredAt: '2026-09-27T09:00:00.000Z' },
      { id: 'e2', description: 'Trabalho concluído', kind: 'DEAL_RELEASE', account: 'AVAILABLE', direction: 'CREDIT', amount: money('500000'), dealId: null, occurredAt: '2026-09-26T09:00:00.000Z' },
      { id: 'e3', description: 'Levantamento', kind: 'PAYOUT', account: 'AVAILABLE', direction: 'DEBIT', amount: money('900000'), dealId: null, occurredAt: '2026-09-27T10:00:00.000Z' },
    ];
    const { container } = render(<StudioMonthCard entries={entries} total={money('1500000')} deals={[base]} now={now} />);
    const bars = [...container.querySelectorAll('.w2-month-bars i')] as HTMLElement[];
    expect(bars).toHaveLength(7);
    // O débito do levantamento não entra; o dia mais alto é 100% e o anterior metade.
    expect(bars[6].style.height).toBe('100%');
    expect(bars[5].style.height).toBe('50%');
  });
});
