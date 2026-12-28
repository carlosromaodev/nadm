import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PhoneRegistration } from './phone-registration';
const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: request }));
const challenge = () => ({ challengeId: 'challenge', expiresAt: new Date(Date.now() + 300000).toISOString(), resendAt: new Date(Date.now() + 60000).toISOString(), simulated: true, demoCode: '123456' });
const renderForm = (onComplete = vi.fn()) => { render(<PhoneRegistration displayName="Ana" role="CREATOR" onComplete={onComplete} />); return onComplete; };
async function send() {
  fireEvent.change(screen.getByLabelText('Número de telefone'), { target: { value: '923 444 555' } });
  fireEvent.click(screen.getByRole('button', { name: 'Receber código por SMS' }));
  await screen.findByLabelText('Código de seis dígitos');
}
beforeEach(() => request.mockReset());
describe('confirmação de número no registo', () => {
  it('valida o número, usa o endpoint SMS e não cria conta antes de confirmar o código', async () => {
    request.mockResolvedValue(challenge()); renderForm();
    expect(screen.getByRole('button', { name: 'Receber código por SMS' })).toBeDisabled();
    await send();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('/registration/sms', { method: 'POST', body: { phone: '+244923444555' } });
    expect(screen.getByText(/nenhum SMS foi enviado/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reenviar em/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Confirmar número e continuar' })).toBeDisabled();
  });
  it('confirma o código no servidor sem enviar userId, telefone ou flag de verificação', async () => {
    const account = { userId: 'ana', phoneVerified: false, developmentOnly: true };
    request.mockResolvedValueOnce(challenge()).mockResolvedValueOnce(account); const completed = renderForm();
    await send();
    fireEvent.change(screen.getByLabelText('Código de seis dígitos'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar número e continuar' }));
    await waitFor(() => expect(completed).toHaveBeenCalledWith(account));
    expect(request).toHaveBeenLastCalledWith('/registration/accounts', { method: 'POST', body: { challengeId: 'challenge', code: '123456', displayName: 'Ana', role: 'CREATOR' } });
  });
  it('não mostra código de demonstração nem diz simulação para SMS real', async () => {
    request.mockResolvedValue({ ...challenge(), simulated: false, demoCode: undefined }); renderForm();
    await send();
    expect(screen.queryByText(/Código de demonstração/)).not.toBeInTheDocument();
  });
  it('expiração impede confirmação e permite pedir um novo código', async () => {
    request.mockResolvedValue({ ...challenge(), expiresAt: new Date(Date.now() - 1000).toISOString(), resendAt: new Date(Date.now() - 1000).toISOString() }); renderForm();
    await send();
    expect(screen.getByText(/O código expirou/)).toBeInTheDocument();
    expect(screen.getByLabelText('Código de seis dígitos')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reenviar código' })).toBeEnabled();
  });
  it('falha do servidor nunca cria sessão local ou conta e mantém o erro visível', async () => {
    request.mockResolvedValueOnce(challenge()).mockRejectedValueOnce(new Error('Código inválido')); const completed = renderForm();
    await send();
    fireEvent.change(screen.getByLabelText('Código de seis dígitos'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar número e continuar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Código inválido'); expect(completed).not.toHaveBeenCalled();
  });
  it('permite alterar o número sem conservar o código anterior', async () => {
    request.mockResolvedValue(challenge()); renderForm(); await send();
    fireEvent.change(screen.getByLabelText('Código de seis dígitos'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Alterar número' }));
    expect(screen.getByLabelText('Número de telefone')).toHaveValue('923444555');
    expect(screen.queryByLabelText('Código de seis dígitos')).not.toBeInTheDocument();
  });
});
