import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import EntrarPage from './page';

const { push, setMode, setTheme, setUserId } = vi.hoisted(() => ({
  push: vi.fn(),
  setMode: vi.fn(),
  setTheme: vi.fn(),
  setUserId: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/entrar',
  useRouter: () => ({ push }),
}));
vi.mock('@/components/theme-provider', () => ({
  useTheme: () => ({ theme: 'dark', setTheme }),
}));
vi.mock('@/lib/session', () => ({
  useSession: () => ({ profile: null, mode: 'buyer', setMode, setUserId }),
}));

beforeEach(() => {
  push.mockReset();
  setMode.mockReset();
  setTheme.mockReset();
  setUserId.mockReset();
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});

describe('P21 · entrada', () => {
  it('repete a mensagem e o rodapé do Design 6 sem uma ação extra', () => {
    render(<EntrarPage />);

    expect(screen.getByRole('heading', { name: 'A tua DM passa a loja.' })).toBeInTheDocument();
    expect(screen.getByText('Nunca publicamos em teu nome.', { exact: false })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Termos' })).toHaveAttribute('href', '#termos');
    expect(screen.getByRole('link', { name: 'Privacidade' })).toHaveAttribute('href', '#privacidade');
    expect(screen.queryByRole('button', { name: 'Experimentar a demonstração' })).not.toBeInTheDocument();
  });

  it('alterna o tema e mantém a demonstração acessível pelos métodos indisponíveis', () => {
    render(<EntrarPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Mudar para o tema claro' }));
    expect(setTheme).toHaveBeenCalledWith('light');

    fireEvent.click(screen.getByRole('button', { name: 'Continuar com Instagram' }));
    expect(screen.getByRole('dialog', { name: 'Ainda não disponível' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Experimentar a NaDM' })).toBeEnabled();
  });

  it('encaminha a entrada por número para o registo SMS', () => {
    render(<EntrarPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Número' }));
    expect(screen.getByRole('heading', { name: 'Cria a tua conta' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Criar conta com SMS/ })).toHaveAttribute('href', '/criar-perfil?next=%2F');
  });
});
