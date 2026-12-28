import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CriarPerfilPage from './page';

const { request, push, setMode, setUserId, sessionState, FakeApiError } = vi.hoisted(() => ({
  request: vi.fn(), push: vi.fn(), setMode: vi.fn(), setUserId: vi.fn(),
  sessionState: { userId: null as string | null },
  FakeApiError: class extends Error { constructor(public status: number, message = 'erro') { super(message); } },
}));
vi.mock('@/lib/api', () => ({ api: request, ApiError: FakeApiError }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/criar-perfil' }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ userId: sessionState.userId, setUserId, refreshProfile: vi.fn(), setMode, profile: null, mode: 'buyer' }) }));

/**
 * O handle está livre — é um 404 em `/profiles/:handle`, como na API — e a
 * consulta das redes devolve uma contagem pronta. Os testes do estado pendente
 * substituem apenas essa chamada, para o percurso completo não depender de um
 * temporizador externo.
 */
const handleLivre = (path: string) => {
  if (path === '/social/capabilities') return Promise.resolve({ available: true });
  if (path === '/registration/sms') return Promise.resolve({ challengeId: 'challenge', simulated: true, demoCode: '123456', expiresAt: new Date(Date.now() + 300000).toISOString(), resendAt: new Date(Date.now() + 60000).toISOString() });
  if (path === '/registration/accounts') return Promise.resolve({ userId: 'creator', phoneVerified: false, developmentOnly: true });
  if (path === '/profiles/me/social-accounts') return Promise.resolve({ accounts: [], available: true });
  if (/social-accounts\/[a-z]+\/refresh$/.test(path)) {
    return Promise.resolve({ platform: 'instagram', handle: 'nayara.kiala', profileUrl: 'https://www.instagram.com/nayara.kiala/', status: 'READY', followers: '48200', collectedAt: '2026-09-28T09:00:00Z' });
  }
  if (path.startsWith('/profiles/') && !path.startsWith('/profiles/me')) return Promise.reject(new FakeApiError(404, 'não existe'));
  return Promise.resolve({ offers: [], handle: 'nayara', userId: 'creator' });
};

beforeEach(() => {
  request.mockReset(); push.mockReset(); setMode.mockReset(); setUserId.mockReset(); localStorage.clear();
  request.mockImplementation(handleLivre);
  sessionState.userId = null; setUserId.mockImplementation((id: string) => { sessionState.userId = id; });
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});

const escolher = (nome: RegExp) => fireEvent.click(screen.getByRole('button', { name: nome }));
/** A acção principal vive no rodapé do ecrã, e é sempre a última. */
const rodape = () => {
  const botao = document.querySelector<HTMLButtonElement>('footer button');
  if (!botao) throw new Error('O rodapé não tem acção.');
  return botao;
};
const avancar = () => fireEvent.click(rodape());
async function confirmarNumero(esperarAcao = true) {
  fireEvent.change(await screen.findByLabelText('Número de telefone'), { target: { value: '923444555' } });
  fireEvent.click(screen.getByRole('button', { name: 'Receber código por SMS' }));
  fireEvent.change(await screen.findByLabelText('Código de seis dígitos'), { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar número e continuar' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  if (esperarAcao) await waitFor(() => expect(rodape()).toBeEnabled());
}

/** Percorre o caminho do criador até ao passo pedido, a preencher o mínimo. */
async function ateAoPasso(passo: 'redes' | 'foto' | 'perfil' | 'nicho' | 'publico' | 'recebimento' | 'dados' | 'identidade' | 'avisos') {
  request.mockImplementation(handleLivre);
  render(<CriarPerfilPage />);
  escolher(/Quero vender o que faço/);
  avancar();
  fireEvent.change(screen.getByLabelText('Nome do perfil'), { target: { value: 'nayara' } });
  await screen.findByText(/Disponível: nadm\.ao\/nayara/);
  avancar();
  if (passo === 'redes') return;
  escolher(/^Instagram/);
  fireEvent.change(screen.getByLabelText(/Instagram · nome de utilizador/), { target: { value: '@nayara.kiala' } });
  fireEvent.click(screen.getByRole('button', { name: /Confirmo que estas contas são minhas/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Procurar' }));
  await confirmarNumero();
  avancar();
  if (passo === 'foto') return;
  fireEvent.click(screen.getByRole('button', { name: 'Saltar' }));
  if (passo === 'perfil') return;
  fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Nayara Kiala' } });
  avancar();
  if (passo === 'nicho') return;
  escolher(/^Maquilhagem$/);
  avancar();
  if (passo === 'publico') return;
  avancar();
  avancar();
  if (passo === 'recebimento') return;
  fireEvent.change(screen.getByLabelText(/Número Express/), { target: { value: '923000000' } });
  avancar();
  if (passo === 'dados') return;
  avancar();
  if (passo === 'identidade') return;
  avancar();
}

describe('P22 · escolher a conta', () => {
  it('começa com criador seleccionado, como o Design 6, e muda de caminho sem criar a conta', () => {
    render(<CriarPerfilPage />);
    expect(screen.getByRole('button', { name: 'Criar conta de criador' })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Quero vender o que faço/ })).toHaveAttribute('aria-pressed', 'true');
    escolher(/Quero acompanhar quem sigo/);
    expect(screen.getByRole('button', { name: 'Criar conta de fã' })).toBeEnabled();
    escolher(/Represento uma marca/);
    expect(screen.getByRole('button', { name: 'Criar conta de marca' })).toBeEnabled();
    expect(document.querySelector('.app-screen')).toHaveAttribute('data-conta', 'marca');
  });
  it('mostra os três comprimentos do design 6 e conta os passos do caminho escolhido', () => {
    render(<CriarPerfilPage />);
    escolher(/Quero vender o que faço/);
    expect(screen.getByText('11 passos')).toBeInTheDocument();
    expect(screen.getByText('grátis · 5% por venda')).toBeInTheDocument();
    escolher(/Quero acompanhar quem sigo/);
    expect(screen.getByText('2 passos')).toBeInTheDocument();
    expect(screen.queryByText('11 passos')).not.toBeInTheDocument();
    escolher(/Represento uma marca/);
    expect(screen.getByText('4 passos')).toBeInTheDocument();
    escolher(/Quero acompanhar quem sigo/);
    expect(screen.getByText('Passo 1 de 2')).toBeInTheDocument();
    escolher(/Quero vender o que faço/);
    expect(screen.getByText('Passo 1 de 11')).toBeInTheDocument();
  });
  it('mostra as onze flores da progressão do criador', async () => {
    await ateAoPasso('redes');
    expect(screen.getByLabelText('Passo 3 de 11').querySelectorAll('svg')).toHaveLength(11);
  });
});

describe('P22 · o caminho do fã', () => {
  it('em dois passos, sem documento e sem perfil público', async () => {
    request.mockImplementation(handleLivre);
    render(<CriarPerfilPage />);
    escolher(/Quero acompanhar quem sigo/);
    avancar();
    expect(screen.getByText('Passo 2 de 2')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Ana' } });
    avancar();
    await confirmarNumero();
    await screen.findByText('Estás dentro');
    expect(request.mock.calls.some(call => call[0] === '/registration/sms')).toBe(true);
    expect(request.mock.calls.some(call => call[0] === '/registration/accounts')).toBe(true);
    expect(request.mock.calls.some(call => call[0] === '/dev/session' || call[0] === '/profiles')).toBe(false);
    expect(setMode).toHaveBeenCalledWith('buyer');
  });
});

describe('P22 · redes do criador', () => {
  it('exige uma rede e a confirmação de que as contas são da pessoa', async () => {
    await ateAoPasso('redes');
    expect(rodape()).toHaveTextContent('Escolhe pelo menos uma rede');
    expect(rodape()).toBeDisabled();
    escolher(/^Instagram/);
    expect(rodape()).toHaveTextContent('Escreve o nome de cada conta');
    fireEvent.change(screen.getByLabelText(/Instagram · nome de utilizador/), { target: { value: '@nayara.kiala' } });
    expect(rodape()).toHaveTextContent('Confirma que as contas são tuas');
    expect(rodape()).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Confirmo que estas contas são minhas/ }));
    // Confirmar a titularidade não chega: enquanto a rede não estiver ligada,
    // não há alcance para somar e o passo não avança.
    expect(rodape()).toHaveTextContent('Liga as redes para continuar');
    expect(rodape()).toBeDisabled();
  });
  it('não mostra contagem de seguidores antes de a ter, e diz porque', async () => {
    await ateAoPasso('redes');
    escolher(/^Instagram/);
    expect(screen.queryByText(/\d\s*seguidores/)).not.toBeInTheDocument();
    expect(screen.queryByText('Alcance somado')).not.toBeInTheDocument();
    expect(screen.getByText(/procura uma conta para começar a somar/)).toBeInTheDocument();
  });
  it('mudar o @ obriga a confirmar outra vez a titularidade', async () => {
    await ateAoPasso('redes');
    escolher(/^Instagram/);
    fireEvent.change(screen.getByLabelText(/Instagram · nome de utilizador/), { target: { value: '@nayara.kiala' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirmo que estas contas são minhas/ }));
    expect(rodape()).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Instagram · nome de utilizador/), { target: { value: '@outra.conta' } });
    expect(rodape()).toBeDisabled();
    expect(rodape()).toHaveTextContent('Confirma que as contas são tuas');
  });
  it('consulta Instagram no passo das redes, antes de criar o perfil', async () => {
    await ateAoPasso('redes');
    request.mockImplementation(path => /social-accounts\/[a-z]+\/refresh$/.test(path)
      ? Promise.resolve({ platform: 'instagram', handle: 'nayara.kiala', profileUrl: null, status: 'PENDING', followers: null, collectedAt: null })
      : handleLivre(path));
    escolher(/^Instagram/);
    fireEvent.change(screen.getByLabelText(/Instagram · nome de utilizador/), { target: { value: '@nayara.kiala' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirmo que estas contas são minhas/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Procurar' }));
    await confirmarNumero(false);
    await screen.findByText(/a consultar em segundo plano/);
    expect(request.mock.calls.some(call => call[0] === '/profiles/me/social-accounts/instagram/refresh')).toBe(true);
    expect(request.mock.calls.some(call => call[0] === '/profiles')).toBe(false);
    expect(screen.getByText('Passo 3 de 11')).toBeInTheDocument();
    // A consulta está a correr, mas o registo **não fica preso à espera dela**:
    // a ligação já está feita, o servidor termina a contagem, e o botão diz que
    // ela ainda vem a caminho.
    expect(rodape()).toHaveTextContent('Continuar · contagem em curso');
    expect(rodape()).toBeEnabled();
    expect(request.mock.invocationCallOrder[request.mock.calls.findIndex(call => call[0] === '/social/capabilities')]).toBeLessThan(request.mock.invocationCallOrder[request.mock.calls.findIndex(call => call[0] === '/registration/sms')]);
  });
  it('não cria actor nem pede SMS quando a consulta social não está configurada', async () => {
    await ateAoPasso('redes');
    escolher(/^Instagram/);
    fireEvent.change(screen.getByLabelText(/Instagram · nome de utilizador/), { target: { value: '@nayara.kiala' } });
    request.mockImplementation(path => path === '/social/capabilities' ? Promise.reject(new FakeApiError(503, 'Indisponível')) : handleLivre(path));
    fireEvent.click(screen.getByRole('button', { name: 'Procurar' }));
    // Sem fornecedor configurado a interface explica-o, e não inventa número.
    expect(await screen.findByText(/ainda não tem um fornecedor configurado/)).toBeInTheDocument();
    expect(request.mock.calls.some(call => call[0] === '/registration/sms' || call[0] === '/registration/accounts')).toBe(false);
  });
});

describe('P22 · fotografia', () => {
  it('repõe o segundo estado do passo 4, com enquadramento e opção de saltar', async () => {
    await ateAoPasso('foto');
    expect(screen.getByText('A tua foto')).toBeInTheDocument();
    expect(screen.getByText('Passo 4 de 11')).toBeInTheDocument();
    expect(screen.getByLabelText('Aproximação da fotografia')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Câmara' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Galeria' })).toBeInTheDocument();
    expect(rodape()).toHaveTextContent('Usar esta foto');
    expect(rodape()).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Saltar' }));
    expect(screen.getByText('Como te apresentas')).toBeInTheDocument();
    expect(screen.getByText('Passo 4 de 11')).toBeInTheDocument();
  });
});

describe('P22 · nicho', () => {
  it('escolhe do catálogo, aceita palavras próprias e para nos três', async () => {
    await ateAoPasso('nicho');
    expect(rodape()).toBeDisabled();
    escolher(/^Maquilhagem$/);
    expect(rodape()).toBeEnabled();
    fireEvent.change(screen.getByLabelText('Procurar'), { target: { value: 'kizomba de rua' } });
    expect(screen.getByText('Não encontrámos «kizomba de rua»')).toBeInTheDocument();
    escolher(/Usar «Kizomba de rua»/);
    fireEvent.change(screen.getByLabelText('Procurar'), { target: { value: '' } });
    escolher(/^Moda$/);
    escolher(/^Humor$/);
    expect(screen.queryByRole('button', { name: /^Maquilhagem$/ })?.getAttribute('aria-pressed')).toBe('false');
  });
});

describe('P22 · público declarado', () => {
  it('começa a zero, deixa saltar vazio e recusa uma repartição a meio', async () => {
    await ateAoPasso('publico');
    expect(screen.getAllByText('ainda a zero')).toHaveLength(3);
    expect(rodape()).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Mais um por cento em Mulheres' }));
    expect(rodape()).toHaveTextContent('As percentagens têm de somar 100');
    expect(rodape()).toBeDisabled();
    expect(screen.getByText('soma 1% · tem de dar 100')).toBeInTheDocument();
  });
  it('nunca desce abaixo de zero', async () => {
    await ateAoPasso('publico');
    fireEvent.click(screen.getByRole('button', { name: 'Menos um por cento em Homens' }));
    expect(screen.getAllByText('ainda a zero')).toHaveLength(3);
  });
});

describe('P22 · recebimento e dados', () => {
  it('valida o Express e o IBAN de acordo com o método escolhido', async () => {
    await ateAoPasso('recebimento');
    expect(rodape()).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Número Express/), { target: { value: '92300000' } });
    expect(rodape()).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Número Express/), { target: { value: '923000000' } });
    expect(rodape()).toBeEnabled();
    escolher(/Conta bancária \(IBAN\)/);
    expect(rodape()).toBeDisabled();
    fireEvent.change(screen.getByLabelText('IBAN'), { target: { value: 'AO06 0040 0000 0000 0001 0123 4' } });
    expect(rodape()).toBeEnabled();
  });
  it('avisa que o documento não é para ser real e não pede fotografias', async () => {
    await ateAoPasso('dados');
    expect(screen.getByText(/não uses um documento real/)).toBeInTheDocument();
    avancar();
    expect(rodape()).toHaveTextContent('Fazer isto mais tarde');
    expect(screen.getByText(/ainda não têm serviço que as receba/)).toBeInTheDocument();
  });
});

describe('P22 · o criador criado', () => {
  it('guarda nichos e Express, lê as redes uma vez e não envia público a meio', async () => {
    await ateAoPasso('avisos');
    avancar();
    await screen.findByText('Perfil criado');
    const calls = request.mock.calls;
    const patch = calls.find(call => call[0] === '/profiles/me' && call[1]?.method === 'PATCH');
    expect(patch?.[1].body.settings).toEqual({ notifications: true, niches: ['Maquilhagem'], category: 'Maquilhagem', expressPhone: '+244923000000' });
    expect(patch?.[1].body.settings.audience).toBeUndefined();
    expect(calls.filter(call => String(call[0]).includes('social-accounts/instagram/refresh'))).toHaveLength(1);
    expect(calls.some(call => call[0] === '/identity-verifications')).toBe(false);
    expect(screen.getByText('nadm.ao/nayara')).toBeInTheDocument();
    expect(screen.getByText('48 200')).toBeInTheDocument();
  });
});

describe('P22 · conta de marca', () => {
  it('confirma o número sem inventar uma empresa no servidor nem vender o pacote pago', async () => {
    request.mockImplementation(handleLivre);
    render(<CriarPerfilPage />);
    escolher(/Represento uma marca/);
    avancar();
    expect(screen.getByText('Passo 2 de 4')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Nome comercial/), { target: { value: 'Óptica Kilamba' } });
    fireEvent.change(screen.getByLabelText(/^NIF/), { target: { value: '12345' } });
    expect(screen.getByText('O NIF de empresa tem dez dígitos.')).toBeInTheDocument();
    expect(rodape()).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/^NIF/), { target: { value: '5000123456' } });
    escolher(/Óptica e saúde visual/);
    avancar();
    expect(screen.getByText('As redes da marca')).toBeInTheDocument();
    escolher(/^Instagram/);
    fireEvent.change(screen.getByLabelText(/Instagram · nome de utilizador/), { target: { value: '@nayara.kiala' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirmo que estas contas são minhas/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Procurar' }));
    await confirmarNumero();
    avancar();
    expect(screen.getByText('Marca Plus')).toBeInTheDocument();
    expect(screen.getByText('Ainda não disponível')).toBeInTheDocument();
    expect(screen.getByText(/precisa de subscrição paga/)).toBeInTheDocument();
    expect(rodape()).toHaveTextContent('Abrir o painel da marca');
    fireEvent.click(rodape());
    expect(await screen.findByText('Pronto para contratar')).toBeInTheDocument();
    fireEvent.click(rodape());
    await waitFor(() => expect(push).toHaveBeenCalledWith('/marca'));
    expect(request.mock.calls.some(call => call[0] === '/profiles' || call[0] === '/dev/session' || call[0] === '/payments')).toBe(false);
    expect(setMode).toHaveBeenCalledWith('brand');
    expect(JSON.parse(localStorage.getItem('nadm.brand-account') ?? '{}')).toMatchObject({ name: 'Óptica Kilamba', taxId: '5000123456', plan: 'marca', reach: null });
  });
});
