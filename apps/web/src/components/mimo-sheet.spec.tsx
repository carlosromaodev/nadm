import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MimoButton, MimoSheet } from './mimo-sheet';

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: request, ApiError: class extends Error {} }));

beforeEach(() => {
  request.mockReset();
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});

describe('folha de mimar · valores', () => {
  it('reparte a taxa dos dois lados sem vírgula flutuante', () => {
    render(<MimoSheet name="Nayara Kiala" onClose={vi.fn()} />);
    expect(screen.getByText('Mimo para Nayara')).toBeInTheDocument();
    expect(screen.getByText('2 500 Kz')).toBeInTheDocument();
    expect(screen.getByText('125 Kz')).toBeInTheDocument();
    expect(screen.getByText('2 625 Kz')).toBeInTheDocument();
    expect(screen.getByText('2 375 Kz')).toBeInTheDocument();
  });
  it('tem os quatro degraus do design 6 e recalcula ao trocar', () => {
    render(<MimoSheet name="Nayara" onClose={vi.fn()} />);
    // O separador de milhar é um espaço inquebrável, e o nome acessível guarda-o.
    // O design escreve o último degrau como «10 mil», e o rótulo inclui a moeda.
    const degrau = (valor: string) => screen.getByRole('button', { name: (/^\d+ \d/.test(valor) ? valor.replace(' ', '\u00a0') : valor) + ' Kz' });
    for (const valor of ['1 000', '2 500', '5 000', '10 mil']) expect(degrau(valor)).toBeInTheDocument();
    fireEvent.click(degrau('10 mil'));
    expect(screen.getByText('10 500 Kz')).toBeInTheDocument();
    expect(screen.getByText('9 500 Kz')).toBeInTheDocument();
  });
  it('o rótulo da acção segue o método escolhido', () => {
    render(<MimoSheet name="Nayara" onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Mimar com 2\u00a0625 Kz' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Pagamento por referência/ }));
    expect(screen.getByRole('button', { name: 'Gerar referência de 2\u00a0625 Kz' })).toBeInTheDocument();
  });
});

describe('folha de mimar · não inventa pagamento', () => {
  it('não chama a API em nenhum passo', () => {
    render(<MimoSheet name="Nayara" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '5\u00a0000 Kz' }));
    fireEvent.click(screen.getByRole('button', { name: /Pagamento por referência/ }));
    fireEvent.click(screen.getByRole('button', { name: /Gerar referência/ }));
    expect(request).not.toHaveBeenCalled();
  });
  it('diz que não cobrou nada, e não gera entidade nem referência', () => {
    render(<MimoSheet name="Nayara Kiala" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Mimar com/ }));
    expect(screen.getByText(/Não foi cobrado nada e Nayara não recebeu nada\./)).toBeInTheDocument();
    expect(screen.queryByText(/Entidade/)).not.toBeInTheDocument();
    expect(screen.queryByText(/recebeu o teu mimo/)).not.toBeInTheDocument();
  });
  it('deixa voltar a escolher sem perder o valor', () => {
    render(<MimoSheet name="Nayara" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '10 mil Kz' }));
    fireEvent.click(screen.getByRole('button', { name: /Mimar com/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Voltar a escolher' }));
    expect(screen.getByRole('button', { name: 'Mimar com 10\u00a0500 Kz' })).toBeInTheDocument();
  });
});

describe('botão de mimar', () => {
  it('só abre a folha ao ser premido, e fecha-a a pedido', () => {
    render(<MimoButton name="Nayara" />);
    expect(screen.queryByText('Quanto queres dar')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mimar' }));
    expect(screen.getByText('Quanto queres dar')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByText('Quanto queres dar')).not.toBeInTheDocument();
  });
});
