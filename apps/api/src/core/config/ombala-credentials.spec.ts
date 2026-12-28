import { describe, expect, it, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import { resolveOmbalaToken } from './ombala-credentials';
vi.mock('node:fs/promises', () => ({ readFile: vi.fn() }));
describe('credencial Ombala partilhada localmente', () => {
  it('prefere a chave específica do NaDM sem ler outro projecto', async () => {
    vi.mocked(readFile).mockClear();
    expect(await resolveOmbalaToken(' local-token ', '/secret/env')).toBe('local-token');
    expect(readFile).not.toHaveBeenCalled();
  });
  it('extrai só a chave e não importa JWT nem base de dados', async () => {
    vi.mocked(readFile).mockResolvedValue('OMBALA_API_TOKEN="shared-token"\nJWT_SECRET=do-not-import\nDATABASE_URL=other-db');
    expect(await resolveOmbalaToken(undefined, '/secure/uorconnect.env')).toBe('shared-token');
  });
  it('falha sem expor o ficheiro ou conteúdos', async () => {
    vi.mocked(readFile).mockRejectedValue(new Error('/secret/env: content token'));
    await expect(resolveOmbalaToken(undefined, '/secret/env')).rejects.toThrow('A credencial Ombala não está disponível no servidor.');
  });
});
