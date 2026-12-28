import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { SocialAccountsEditor, SocialReachDetails } from './social-accounts';
vi.mock('@/lib/api', () => ({ api: vi.fn() }));
vi.mock('@/lib/creator-api', () => ({ creatorDeadline: () => '' }));
const call = vi.mocked(api);
describe('editor de redes', () => {
  beforeEach(() => call.mockReset()); afterEach(cleanup);
  it('mostra os três campos e explica configuração ausente sem contagens falsas', async () => {
    call.mockResolvedValue({ available: false, accounts: [] }); render(<SocialAccountsEditor userId="creator" />);
    expect(await screen.findByLabelText('Instagram · nome de utilizador')).toBeInTheDocument();
    expect(screen.getByLabelText('TikTok · nome de utilizador')).toBeInTheDocument();
    expect(screen.getByLabelText('Facebook · nome de utilizador')).toBeInTheDocument();
    expect(screen.getByText(/ainda não tem um fornecedor configurado/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Instagram · nome de utilizador'), { target: { value: '@creator' } });
    expect(screen.getAllByRole('button', { name: 'Consultar seguidores' })[0]).toBeDisabled();
    expect(call).toHaveBeenCalledTimes(1);
  });
  it('envia só o @ e mostra estado pendente, sem declarar conta verificada', async () => {
    call.mockResolvedValueOnce({ available: true, accounts: [] }).mockResolvedValueOnce({ platform: 'instagram', handle: 'creator', profileUrl: 'https://www.instagram.com/creator/', status: 'PENDING', followers: null, collectedAt: null });
    render(<SocialAccountsEditor userId="creator" />);
    const field = await screen.findByLabelText('Instagram · nome de utilizador');
    fireEvent.change(field, { target: { value: '@creator' } });
    fireEvent.click(within(field.closest('form')!).getByRole('button', { name: 'Consultar seguidores' }));
    await waitFor(() => expect(call).toHaveBeenCalledWith('/profiles/me/social-accounts/instagram/refresh', { actorUserId: 'creator', method: 'POST', body: { handle: '@creator' } }));
    expect(await screen.findByText(/A consultar em segundo plano/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'A consultar…' })).toBeDisabled();
  });
  it('desactiva só as redes sem fornecedor, sem esconder as restantes', async () => {
    call.mockResolvedValue({ available: true, supportedPlatforms: ['instagram'], accounts: [] });
    render(<SocialAccountsEditor userId="creator" />);
    const instagram = await screen.findByLabelText('Instagram · nome de utilizador');
    const tiktok = screen.getByLabelText('TikTok · nome de utilizador');
    fireEvent.change(instagram, { target: { value: '@creator' } });
    fireEvent.change(tiktok, { target: { value: '@creator' } });
    expect(within(instagram.closest('form')!).getByRole('button', { name: 'Consultar seguidores' })).toBeEnabled();
    expect(within(tiktok.closest('form')!).getByRole('button', { name: 'Consultar seguidores' })).toBeDisabled();
    expect(screen.getByText('Contagem ainda não configurada para TikTok.')).toBeInTheDocument();
  });
  it('deixa actualizar outra vez logo depois de a contagem chegar', async () => {
    const pronta = { platform: 'instagram', handle: 'creator', profileUrl: 'https://www.instagram.com/creator/', status: 'READY', followers: '48200', collectedAt: '2026-09-28T09:00:00Z' };
    call.mockResolvedValueOnce({ available: true, accounts: [pronta] });
    render(<SocialAccountsEditor userId="creator" />);
    const field = await screen.findByLabelText('Instagram · nome de utilizador');
    const botao = within(field.closest('form')!).getByRole('button', { name: 'Actualizar seguidores' });
    // Sem prazo nenhum a cumprir: o botão está disponível com a contagem à vista.
    expect(botao).toBeEnabled();
    expect(screen.getByText(/48 200 seguidores/)).toBeInTheDocument();
    expect(screen.queryByText(/Próxima consulta/)).not.toBeInTheDocument();
    expect(screen.queryByText(/24h/)).not.toBeInTheDocument();
  });
  it('não apresenta erro de rede como zero seguidores', () => {
    render(<SocialReachDetails accounts={[]} own={true} error="offline" />);
    expect(screen.getByText(/Não foi possível carregar o alcance/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Gerir as minhas redes/ })).toHaveAttribute('href', '/estudio/perfil?tab=appearance');
  });
});
