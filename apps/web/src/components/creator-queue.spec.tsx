import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AvailabilityWindow, Deal, Offer } from '@/lib/api';
import { CreatorQueue, SlotFlowers, deadlineProgress, slotsNote } from './creator-queue';

vi.mock('next/link', () => ({ default: ({ children, ...props }: { children: React.ReactNode }) => <a {...props}>{children}</a> }));

const money = (amount: string) => ({ amount, currency: 'AOA' });
const base: Deal = {
  id: 'deal-1', reference: 'DM-77', status: 'ACCEPTED', escrowStatus: 'HELD',
  price: money('1800000'), buyerFee: money('90000'), amount: money('1890000'),
  platformFee: money('180000'), creatorFee: money('90000'), creatorNet: money('1710000'),
  offer: { id: 'offer', title: 'Resposta em vídeo', kind: 'CUSTOM_SERVICE', slaHours: 48, revisionsIncluded: 1 },
  revisionCount: 0, revisionsRemaining: 1, brief: null,
  createdAt: '2026-09-27T10:00:00.000Z', acceptedAt: '2026-09-27T10:00:00.000Z',
  dueAt: '2026-09-27T20:00:00.000Z', expiresAt: null, lastMessageAt: null,
};
const now = new Date('2026-09-27T15:00:00.000Z');

describe('anel de prazo da fila de DM', () => {
  it('mede quanto do prazo já passou', () => {
    expect(deadlineProgress(base, now)).toBe(50);
    expect(deadlineProgress(base, new Date('2026-09-27T10:00:00.000Z'))).toBe(0);
  });
  it('fica entre 0 e 100 mesmo com o prazo passado ou o relógio atrás', () => {
    expect(deadlineProgress(base, new Date('2026-09-28T23:00:00.000Z'))).toBe(100);
    expect(deadlineProgress(base, new Date('2026-09-26T00:00:00.000Z'))).toBe(0);
  });
  it('sem prazo não há anel — devolve nulo em vez de uma percentagem inventada', () => {
    expect(deadlineProgress({ ...base, dueAt: null, expiresAt: null }, now)).toBeNull();
    expect(deadlineProgress({ ...base, dueAt: 'depois de amanhã' }, now)).toBeNull();
  });
  it('um prazo que acaba antes de começar não conta', () => {
    expect(deadlineProgress({ ...base, dueAt: '2026-09-27T09:00:00.000Z' }, now)).toBeNull();
  });
});

describe('fila de DM', () => {
  it('mostra o que o criador recebe, e não o que o comprador paga', () => {
    render(<CreatorQueue deals={[base]} />);
    expect(screen.getByText('17 100 Kz')).toBeInTheDocument();
    expect(screen.queryByText('18 900 Kz')).not.toBeInTheDocument();
    expect(screen.getByText('Resposta em vídeo')).toBeInTheDocument();
  });
  it('mostra quem pediu, como no design', () => {
    render(<CreatorQueue deals={[{ ...base, counterparty: { displayName: 'Hélder Miguel' } }]} />);
    expect(screen.getByText('Hélder Miguel')).toBeInTheDocument();
  });
  it('sem nome na listagem, identifica pela referência em vez de inventar alguém', () => {
    render(<CreatorQueue deals={[{ ...base, counterparty: null }]} />);
    expect(screen.getByText('DM-77')).toBeInTheDocument();
  });
});

describe('vagas por oferta', () => {
  const offer = (id: string, title: string): Offer => ({ id, title, description: null, price: money('1800000'), slaHours: 48, revisionsIncluded: 1, requiresBrief: true, kind: 'BOOKING' });
  const window = (offerId: string, total: number, free: number, startsAt = '2026-09-27T09:00:00.000Z'): AvailabilityWindow =>
    ({ id: offerId + startsAt, offerId, startsAt, endsAt: '2026-09-27T18:00:00.000Z', slotsTotal: total, slotsFree: free });

  it('conta as livres, no singular e no plural, e diz quando esgota', () => {
    expect(slotsNote(5, 2)).toBe('3 vagas livres de 5');
    expect(slotsNote(5, 4)).toBe('1 vaga livre de 5');
    expect(slotsNote(5, 5)).toBe('esgotado hoje');
    expect(slotsNote(5, 9)).toBe('esgotado hoje');
  });
  it('desenha uma flor por vaga da oferta, com tecto para não partir o telefone', () => {
    const { container } = render(<SlotFlowers offers={[offer('a', 'Chamada de 15 min')]} windows={[window('a', 40, 40)]} now={now} />);
    expect(container.querySelectorAll('svg')).toHaveLength(8);
    expect(screen.getByText('Chamada de 15 min')).toBeInTheDocument();
  });
  it('soma as janelas de hoje e ignora as de outro dia', () => {
    render(<SlotFlowers offers={[offer('a', 'Chamada')]} windows={[window('a', 3, 1), window('a', 2, 2, '2026-09-30T09:00:00.000Z')]} now={now} />);
    expect(screen.getByText('1 vaga livre de 3')).toBeInTheDocument();
  });
  it('uma oferta sem janela para hoje não aparece', () => {
    const { container } = render(<SlotFlowers offers={[offer('a', 'Chamada'), offer('b', 'Vídeo')]} windows={[window('a', 2, 0)]} now={now} />);
    expect(screen.getByText('esgotado hoje')).toBeInTheDocument();
    expect(screen.queryByText('Vídeo')).not.toBeInTheDocument();
    expect(container.querySelectorAll('.p12-slot-row')).toHaveLength(1);
  });
  it('sem janelas nenhumas não desenha nada', () => {
    const { container } = render(<SlotFlowers offers={[offer('a', 'Chamada')]} windows={[]} now={now} />);
    expect(container.firstChild).toBeNull();
  });
});
