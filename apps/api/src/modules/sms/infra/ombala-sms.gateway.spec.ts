import { describe, expect, it, vi } from 'vitest';
import { BusinessRuleError } from '@/core/errors/domain-error';
import { normalizeAngolanSmsPhone, OmbalaSmsGateway } from './ombala-sms.gateway';
const options = { baseUrl: 'https://api.useombala.ao', token: 'test-secret', sender: 'NaDM' };
describe('SMS Ombala (contrato uorconnect, sem envios reais)', () => {
  it.each(['+244 923 456 789', '923456789', '00244923456789', '244923456789'])('normaliza %s para o número local esperado', phone => {
    expect(normalizeAngolanSmsPhone(phone)).toBe('923456789');
  });
  it('envia Token e from/to/message e devolve só a referência', async () => {
    const http = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ data: { message_id: 'msg-1' }, secret: 'not-public' }, { status: 201 }));
    const gateway = new OmbalaSmsGateway(options, http);
    expect(await gateway.send({ to: '+244923456789', message: 'NaDM: tens um novo pedido.' })).toEqual({ providerReference: 'msg-1' });
    const [url, request] = http.mock.calls[0];
    expect(url).toBe('https://api.useombala.ao/v1/messages');
    expect(request?.headers).toMatchObject({ Authorization: 'Token test-secret' });
    expect(JSON.parse(request!.body as string)).toEqual({ from: 'NaDM', to: '923456789', message: 'NaDM: tens um novo pedido.' });
    expect(request?.redirect).toBe('error');
  });
  it('recusa telefone e mensagem inválidos sem chamar o fornecedor', async () => {
    const http = vi.fn<typeof fetch>(); const gateway = new OmbalaSmsGateway(options, http);
    for (const phone of ['+351912345678', '123', '+244123456789', '+244923456789,923111111'])
      await expect(gateway.send({ to: phone, message: 'NaDM' })).rejects.toThrow(BusinessRuleError);
    for (const message of ['', ' ', 'a'.repeat(481)]) await expect(gateway.send({ to: '+244923456789', message })).rejects.toThrow(BusinessRuleError);
    expect(http).not.toHaveBeenCalled();
  });
  it('sanitiza erros, timeouts e rejeições sem repetição automática', async () => {
    const http = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('test-secret phone message', { status: 401 }))
      .mockRejectedValueOnce(new Error('test-secret network failure'))
      .mockResolvedValueOnce(Response.json({ success: false, error: 'test-secret' }));
    const gateway = new OmbalaSmsGateway(options, http);
    for (let index = 0; index < 3; index++) await expect(gateway.send({ to: '+244923456789', message: 'NaDM' })).rejects.toThrow('Não foi possível confirmar a aceitação do SMS pela Ombala.');
    expect(http).toHaveBeenCalledTimes(3);
  });
});
