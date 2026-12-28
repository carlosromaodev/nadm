/**
 * O P22 do design 6 — a criação de conta.
 *
 * O design 6 separou o que era um par «vendo / compro» em **três contas**, com
 * caminhos de comprimento diferente: criador em 11 passos, fã em 2 e marca em
 * 4. Esta é a parte decidível sem interface: a sequência de cada conta, o
 * número que o cabeçalho mostra e a validação de cada passo.
 *
 * Os valores ilustrativos do protótipo (48 200 seguidores, 71% mulheres, o BI
 * da Nayara) **não entram aqui**. O público começa a zero e é a pessoa que o
 * escreve, porque inventar a audiência de alguém seria inventar o argumento de
 * venda dela.
 */

export type AccountKind = 'creator' | 'fan' | 'brand';

export type Step =
  | 'tipo'
  | 'link' | 'redes' | 'foto' | 'perfil' | 'nicho' | 'publico' | 'oferta' | 'recebimento' | 'dados' | 'identidade' | 'avisos'
  | 'nome'
  | 'marcaEmpresa' | 'marcaRedes' | 'marcaPacote';

/**
 * A ordem navegável de cada conta. No caminho de criador existem 12 estados,
 * mas 11 passos visuais: `foto` e `perfil` são as duas metades do passo 4 no
 * Design 6. A imagem escolhida é enquadrada localmente; o servidor ainda não a
 * recebe, por isso o ecrã também pode ser saltado.
 */
export const SEQUENCES: Record<AccountKind, Step[]> = {
  creator: ['tipo', 'link', 'redes', 'foto', 'perfil', 'nicho', 'publico', 'oferta', 'recebimento', 'dados', 'identidade', 'avisos'],
  fan: ['tipo', 'nome'],
  brand: ['tipo', 'marcaEmpresa', 'marcaRedes', 'marcaPacote'],
};

/**
 * O nome de cada passo, para a lista lateral do registo em secretária (v8).
 *
 * O quadro `criar` do `NaDMWebApp` põe a lista inteira à esquerda, com o passo
 * actual em destaque — quem está a meio de onze passos precisa de ver quantos
 * faltam e o que são.
 */
export const STEP_NAMES: Record<Step, string> = {
  tipo: 'Tipo de conta',
  link: 'O teu link',
  redes: 'Redes sociais',
  foto: 'Fotografia',
  perfil: 'Perfil',
  nicho: 'Nichos',
  publico: 'Público',
  oferta: 'Primeira oferta',
  recebimento: 'Onde recebes',
  dados: 'Dados pessoais',
  identidade: 'Identidade',
  avisos: 'Avisos',
  nome: 'O teu nome',
  marcaEmpresa: 'A marca',
  marcaRedes: 'Redes da marca',
  marcaPacote: 'Pacote',
};

export const FLOW_TOTALS: Record<AccountKind, number> = { creator: 11, fan: 2, brand: 4 };

const CREATOR_PROGRESS: Partial<Record<Step, number>> = {
  tipo: 1, link: 2, redes: 3, foto: 4, perfil: 4, nicho: 5, publico: 6,
  oferta: 7, recebimento: 8, dados: 9, identidade: 10, avisos: 11,
};

/** O total desenhado no cabeçalho, que pode diferir do número de estados. */
export function flowTotal(kind: AccountKind | null): number {
  return FLOW_TOTALS[kind ?? 'creator'];
}

/** O número que o Design 6 apresenta para um estado do fluxo. */
export function progressStep(kind: AccountKind | null, step: Step): number {
  const resolved = kind ?? 'creator';
  if (resolved === 'creator') return CREATOR_PROGRESS[step] ?? 1;
  const index = SEQUENCES[resolved].indexOf(step);
  return index < 0 ? 1 : index + 1;
}

export function sequenceOf(kind: AccountKind | null): Step[] {
  return kind ? SEQUENCES[kind] : SEQUENCES.creator;
}

/** O nome do fluxo, como o cabeçalho o mostra antes e depois de escolher. */
export function flowName(kind: AccountKind | null): string {
  return kind === 'fan' ? 'Conta de fã' : kind === 'brand' ? 'Conta de marca' : kind === 'creator' ? 'Conta de criador' : 'Criar conta';
}

export const ACCOUNT_KINDS: { kind: AccountKind; account: string; title: string; note: string; points: string[]; steps: string; price: string }[] = [
  {
    kind: 'creator', account: 'Conta de criador', title: 'Quero vender o que faço',
    note: 'Tenho público nas redes e quero ser pago pelos pedidos que já me chegam na DM.',
    points: ['Link próprio para a bio', 'Ofertas com preço e vagas', 'Alcance somado das tuas redes'], steps: '11 passos', price: 'grátis · 5% por venda',
  },
  {
    kind: 'fan', account: 'Conta de fã', title: 'Quero acompanhar quem sigo',
    note: 'Não vendo nada. Quero ver o que os meus criadores publicam, reagir, comentar, mimar e às vezes pedir um vídeo.',
    points: ['Feed só com quem segues', 'Uma DM grátis por semana a cada um', 'Sem perfil público nem documento'], steps: '2 passos', price: 'grátis',
  },
  {
    kind: 'brand', account: 'Conta de marca', title: 'Represento uma marca',
    note: 'Quero contratar criadores para campanhas, comparar o alcance deles e aprovar entregas com a minha equipa.',
    points: ['Alcance e taxa de resposta', 'Propostas a vários criadores', 'Campanhas agrupadas'], steps: '4 passos', price: 'grátis · Plus indisponível',
  },
];

export const CONTINUE_LABEL: Record<AccountKind, string> = {
  creator: 'Criar conta de criador',
  fan: 'Criar conta de fã',
  brand: 'Criar conta de marca',
};

/* ── Nichos e sectores ──────────────────────────────────────────────────── */

/** O catálogo do design 6, sem as contagens de criadores: são do protótipo. */
export const NICHES = [
  'Maquilhagem', 'Cabelo natural', 'Moda', 'Humor', 'Música', 'Dança',
  'Culinária angolana', 'Futebol', 'Fitness', 'Maternidade', 'Tecnologia', 'Viagens',
] as const;

export const SECTORS = [
  'Óptica e saúde visual', 'Moda e vestuário', 'Beleza e cosmética', 'Restauração',
  'Telecomunicações', 'Banca e seguros', 'Imobiliário', 'Educação', 'Farmácia', 'Automóvel',
] as const;

export const MAX_NICHES = 3;

const fold = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function searchCatalogue(catalogue: readonly string[], query: string): string[] {
  const needle = fold(query.trim());
  return needle ? catalogue.filter(item => fold(item).includes(needle)) : [...catalogue];
}

/** Alternar um nicho respeita o limite deitando fora o mais antigo. */
export function toggleChoice(chosen: string[], label: string, max: number): string[] {
  if (chosen.includes(label)) return chosen.filter(item => item !== label);
  return [...chosen, label].slice(-max);
}

/** O que a pessoa escreveu, com a primeira letra grande e sem espaços à volta. */
export function ownLabel(query: string): string {
  const clean = query.trim().replace(/\s+/g, ' ').slice(0, 40);
  return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : '';
}

/* ── O público declarado ────────────────────────────────────────────────── */

export const AUDIENCE_GENDERS = ['Mulheres', 'Homens', 'Outro ou não indicado'] as const;
export const AUDIENCE_AGES = ['13–17', '18–24', '25–34', '35–44', '45+'] as const;
export const AUDIENCE_PLACES = ['Luanda', 'Benguela', 'Huíla', 'Outras províncias', 'Fora de Angola'] as const;

export type AudienceGroup = 'gender' | 'age' | 'place';
export type Audience = Record<AudienceGroup, Record<string, number>>;

export const AUDIENCE_LABELS: Record<AudienceGroup, readonly string[]> = {
  gender: AUDIENCE_GENDERS,
  age: AUDIENCE_AGES,
  place: AUDIENCE_PLACES,
};

/** Tudo a zero: a audiência de alguém não se adivinha. */
export function emptyAudience(): Audience {
  const zero = (labels: readonly string[]) => Object.fromEntries(labels.map(label => [label, 0]));
  return { gender: zero(AUDIENCE_GENDERS), age: zero(AUDIENCE_AGES), place: zero(AUDIENCE_PLACES) };
}

export function audienceSum(group: Record<string, number>): number {
  return Object.values(group).reduce((total, value) => total + value, 0);
}

/**
 * Um passo a mais ou a menos nunca sai do intervalo, e o total continua a ser
 * verificado à parte: limitar cada campo a 100 não impede três campos de somar
 * 240.
 */
export function stepAudience(audience: Audience, group: AudienceGroup, label: string, delta: number): Audience {
  const current = audience[group][label] ?? 0;
  const next = Math.max(0, Math.min(100, current + delta));
  return { ...audience, [group]: { ...audience[group], [label]: next } };
}

export function audienceComplete(audience: Audience): boolean {
  return (['gender', 'age', 'place'] as AudienceGroup[]).every(group => audienceSum(audience[group]) === 100);
}

/** Vazio é legítimo: quem não sabe os números salta o passo em vez de os inventar. */
export function audienceEmpty(audience: Audience): boolean {
  return (['gender', 'age', 'place'] as AudienceGroup[]).every(group => audienceSum(audience[group]) === 0);
}

export function audienceNote(sum: number): string {
  return sum === 100 ? 'soma 100%' : `soma ${sum}% · tem de dar 100`;
}

/** O que segue para o servidor: só grupos completos, e nunca meio grupo. */
export function audiencePayload(audience: Audience): Audience | null {
  return audienceComplete(audience) ? audience : null;
}

/* ── Onde o criador recebe ──────────────────────────────────────────────── */

export type PayoutChoice = 'express' | 'iban';

export const EXPRESS_PATTERN = /^9\d{8}$/;
/** IBAN angolano: AO06 mais 21 dígitos. Aqui só se verifica a forma. */
export const IBAN_PATTERN = /^AO\d{23}$/;

export function normalizeIban(value: string): string {
  return value.replace(/\s+/g, '').toUpperCase();
}

export function validPayoutTarget(choice: PayoutChoice, express: string, iban: string): boolean {
  return choice === 'express' ? EXPRESS_PATTERN.test(express) : IBAN_PATTERN.test(normalizeIban(iban));
}
