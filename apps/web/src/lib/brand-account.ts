/**
 * A identidade da marca — **neste navegador e mais nada**.
 *
 * O design 6 acrescentou uma conta de marca com nome comercial, NIF, sector e
 * pacote. Nada disto existe no servidor: a marca continua a ser um modo de
 * organizar os pedidos da mesma conta, como o design 4 já dizia. Guardar isto
 * aqui deixa o workspace dizer o nome da marca sem inventar uma entidade
 * empresarial que a base de dados não tem.
 *
 * O pacote pago (Marca Plus, 45 000 Kz/mês, taxa a 3%) **não é escolhível**:
 * mudaria a taxa de uma campanha, e taxas não se mudam num ficheiro do
 * navegador.
 */

const KEY = 'nadm.brand-account';

export interface BrandAccount {
  name: string;
  taxId: string;
  sector: string;
  /** Alcance somado das redes da marca, em texto — declarado, não medido. */
  reach: string | null;
  plan: 'marca';
}

export function readBrandAccount(): BrandAccount | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<BrandAccount>;
    return value.name ? { name: value.name, taxId: value.taxId ?? '', sector: value.sector ?? '', reach: value.reach ?? null, plan: 'marca' } : null;
  } catch { return null; }
}

export function writeBrandAccount(account: Omit<BrandAccount, 'plan'>): void {
  try { window.localStorage.setItem(KEY, JSON.stringify({ ...account, plan: 'marca' })); } catch { /* Uma preferência opcional. */ }
}

/** NIF angolano de empresa: dez dígitos. Só a forma se verifica aqui. */
export const TAX_ID_PATTERN = /^\d{10}$/;
