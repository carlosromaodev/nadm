import { describe, expect, it, vi } from 'vitest';
import type { ArgumentsHost } from '@nestjs/common';
import { BusinessRuleError, ExternalServiceUnavailableError, ForbiddenActionError, ResourceConflictError, ResourceNotFoundError } from '../errors/domain-error';
import { DomainExceptionFilter } from './domain-exception.filter';

describe('erros de domínio no transporte HTTP', () => {
  it.each([
    [new ResourceNotFoundError('Recurso', 'me'), 404],
    [new ForbiddenActionError('Sem acesso.'), 403],
    [new ResourceConflictError('Conflito.'), 409],
    [new BusinessRuleError('Nome inválido.'), 422],
    [new ExternalServiceUnavailableError('Serviço não configurado.'), 503],
  ] as const)('preserva o tipo de erro %s', (error, status) => {
    const json = vi.fn();
    const response = { status: vi.fn(() => ({ json })) };
    const host = { switchToHttp: () => ({ getResponse: () => response }) } as ArgumentsHost;
    new DomainExceptionFilter().catch(error, host);
    expect(response.status).toHaveBeenCalledWith(status);
    expect(json).toHaveBeenCalledWith({ statusCode: status, error: error.name, message: error.message });
  });
});
