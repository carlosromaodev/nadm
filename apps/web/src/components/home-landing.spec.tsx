import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HomeLanding } from './home-landing';

const { setTheme } = vi.hoisted(() => ({ setTheme: vi.fn() }));
vi.mock('@/components/theme-provider', () => ({ useTheme: () => ({ theme: 'dark', preference: 'dark', setTheme }) }));
vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => <a href={href} {...props}>{children}</a>,
}));

beforeEach(() => { setTheme.mockReset(); });

describe('home pública · o que promete', () => {
  it('leva a criar conta e a entrar, e não a lado nenhum inventado', () => {
    render(<HomeLanding />);
    // O título parte em duas linhas no desenho; o que importa é a frase.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/A tua DM\s*passa a loja\./);
    const destinos = screen.getAllByRole('link').map(link => link.getAttribute('href'));
    expect(destinos).toContain('/criar-perfil');
    expect(destinos).toContain('/entrar');
    // Tudo aponta para dentro: rotas da aplicação ou âncoras da própria página.
    // Uma landing com um destino externo escondido é como se espalha lixo.
    expect(destinos.every(destino => destino?.startsWith('/') || destino?.startsWith('#'))).toBe(true);
  });
  it('cada porta leva ao registo com o papel certo', () => {
    render(<HomeLanding />);
    const porta = () => screen.getByRole('link', { name: /Criar conta de/ });
    expect(porta()).toHaveAttribute('href', '/criar-perfil?role=creator');
    fireEvent.click(screen.getByRole('tab', { name: /Fã/ }));
    expect(porta()).toHaveAttribute('href', '/criar-perfil?role=fan');
    fireEvent.click(screen.getByRole('tab', { name: /Marca/ }));
    expect(porta()).toHaveAttribute('href', '/criar-perfil?role=brand');
  });
  it('só uma porta está escolhida de cada vez', () => {
    render(<HomeLanding />);
    const escolhidas = () => screen.getAllByRole('tab').filter(aba => aba.getAttribute('aria-selected') === 'true');
    expect(escolhidas()).toHaveLength(1);
    fireEvent.click(screen.getByRole('tab', { name: /Marca/ }));
    expect(escolhidas()).toHaveLength(1);
    expect(escolhidas()[0]).toHaveTextContent('Marca');
  });
});

describe('home pública · a conta do dinheiro', () => {
  it('reparte 5% de cada lado, sem vírgula flutuante', () => {
    render(<HomeLanding />);
    const calculadora = document.querySelector('.home-calc') as HTMLElement;
    // 18 000 Kz: o fã paga 18 900, a NaDM fica com 1 800, o criador recebe 17 100.
    expect(within(calculadora).getByText('18 900 Kz')).toBeInTheDocument();
    expect(within(calculadora).getByText('1 800 Kz')).toBeInTheDocument();
    expect(within(calculadora).getByText('17 100 Kz')).toBeInTheDocument();
  });
  it('recalcula ao trocar de degrau, e mantém os inteiros certos', () => {
    render(<HomeLanding />);
    const calculadora = document.querySelector('.home-calc') as HTMLElement;
    // O separador de milhar é um espaço inquebrável, e o nome acessível guarda-o.
    fireEvent.click(within(calculadora).getByRole('button', { name: '3\u00a0500 Kz' }));
    expect(within(calculadora).getByText('3 675 Kz')).toBeInTheDocument();
    expect(within(calculadora).getByText('350 Kz')).toBeInTheDocument();
    expect(within(calculadora).getByText('3 325 Kz')).toBeInTheDocument();

    fireEvent.click(within(calculadora).getByRole('button', { name: '45\u00a0000 Kz' }));
    expect(within(calculadora).getByText('47 250 Kz')).toBeInTheDocument();
    expect(within(calculadora).getByText('42 750 Kz')).toBeInTheDocument();
  });
  it('a taxa mostrada são as duas metades somadas', () => {
    render(<HomeLanding />);
    const calculadora = document.querySelector('.home-calc') as HTMLElement;
    // 5% de 18 000 de cada lado = 900 + 900. A home mostra o total da NaDM.
    expect(within(calculadora).getByText('1 800 Kz')).toBeInTheDocument();
    expect(within(calculadora).queryByText('900 Kz')).not.toBeInTheDocument();
  });
});

describe('home pública · o cartão é ilustração', () => {
  it('não vai buscar nenhum criador vivo à API', () => {
    const pedido = vi.fn();
    vi.stubGlobal('fetch', pedido);
    render(<HomeLanding />);
    expect(pedido).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
  it('mostra o alcance somado das quatro redes do exemplo', () => {
    render(<HomeLanding />);
    // 48 200 + 12 400 + 5 300 + 3 100 = 69 000.
    expect(screen.getByText('69 mil')).toBeInTheDocument();
    expect(screen.getByText('Alcance total · 4 redes')).toBeInTheDocument();
  });
});

describe('home pública · tema', () => {
  it('o botão de tema troca, e diz o que faz', () => {
    render(<HomeLanding />);
    fireEvent.click(screen.getByRole('button', { name: 'Mudar para o tema claro' }));
    expect(setTheme).toHaveBeenCalledWith('light');
  });
});
