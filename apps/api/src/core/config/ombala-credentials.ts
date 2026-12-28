import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
/** Lê apenas a chave solicitada; nunca importa DB, JWT ou configurações do uorconnect. */
export async function resolveOmbalaToken(token?: string, credentialsFile?: string): Promise<string> {
  if (token?.trim()) return token.trim();
  try {
    const source = parseEnv(await readFile(credentialsFile!, 'utf8'));
    if (source.OMBALA_API_TOKEN?.trim()) return source.OMBALA_API_TOKEN.trim();
  } catch { /* Mensagem sanitizada; não expõe caminhos nem conteúdo. */ }
  throw new Error('A credencial Ombala não está disponível no servidor.');
}
