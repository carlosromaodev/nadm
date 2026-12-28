import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_KINDS, AUDIENCE_LABELS, FLOW_TOTALS, MAX_NICHES, NICHES, SECTORS, SEQUENCES,
  audienceComplete, audienceEmpty, audienceNote, audiencePayload, audienceSum,
  emptyAudience, flowName, flowTotal, normalizeIban, ownLabel, progressStep, searchCatalogue,
  sequenceOf, stepAudience, toggleChoice, validPayoutTarget,
} from './onboarding';

describe('P22 · as três contas', () => {
  it('tem 11 passos visuais e os dois estados do passo 4 do criador', () => {
    expect(SEQUENCES.creator).toHaveLength(12);
    expect(SEQUENCES.fan).toHaveLength(2);
    expect(SEQUENCES.brand).toHaveLength(4);
    expect(FLOW_TOTALS).toEqual({ creator: 11, fan: 2, brand: 4 });
    expect(progressStep('creator', 'foto')).toBe(4);
    expect(progressStep('creator', 'perfil')).toBe(4);
    expect(flowTotal('creator')).toBe(11);
  });
  it('começa sempre pela escolha do tipo de conta', () => {
    for (const steps of Object.values(SEQUENCES)) expect(steps[0]).toBe('tipo');
  });
  it('só pede documento e recebimento a quem vende', () => {
    expect(SEQUENCES.creator).toContain('identidade');
    expect(SEQUENCES.fan).not.toContain('identidade');
    expect(SEQUENCES.brand).not.toContain('identidade');
    expect(SEQUENCES.fan).not.toContain('recebimento');
  });
  it('anuncia em cada cartão o número de passos que depois cumpre', () => {
    for (const option of ACCOUNT_KINDS) {
      expect(option.steps).toBe(`${FLOW_TOTALS[option.kind]} passos`);
    }
  });
  it('sem escolha feita usa a sequência do criador e o nome genérico', () => {
    expect(sequenceOf(null)).toEqual(SEQUENCES.creator);
    expect(flowName(null)).toBe('Criar conta');
    expect(flowName('brand')).toBe('Conta de marca');
  });
});

describe('P22 · conteúdos dos cartões de conta', () => {
  it('apresenta o número de passos e o preço da conta seleccionada', () => {
    expect(ACCOUNT_KINDS.map(kind => kind.steps)).toEqual(['11 passos', '2 passos', '4 passos']);
    expect(ACCOUNT_KINDS.map(kind => kind.price)).toEqual(['grátis · 5% por venda', 'grátis', 'grátis · Plus indisponível']);
  });
});

describe('nichos e sectores', () => {
  it('procura sem acentos e sem maiúsculas', () => {
    expect(searchCatalogue(NICHES, 'MUSICA')).toEqual(['Música']);
    expect(searchCatalogue(SECTORS, 'optica')).toEqual(['Óptica e saúde visual']);
  });
  it('procura vazia devolve o catálogo completo, numa cópia', () => {
    const all = searchCatalogue(NICHES, '   ');
    expect(all).toHaveLength(NICHES.length);
    expect(all).not.toBe(NICHES);
  });
  it('sem resultados devolve lista vazia', () => expect(searchCatalogue(NICHES, 'kizomba')).toEqual([]));
  it('escolher alterna e para no limite, largando o mais antigo', () => {
    let chosen = toggleChoice([], 'Moda', MAX_NICHES);
    chosen = toggleChoice(chosen, 'Humor', MAX_NICHES);
    chosen = toggleChoice(chosen, 'Música', MAX_NICHES);
    expect(chosen).toEqual(['Moda', 'Humor', 'Música']);
    chosen = toggleChoice(chosen, 'Dança', MAX_NICHES);
    expect(chosen).toEqual(['Humor', 'Música', 'Dança']);
    expect(toggleChoice(chosen, 'Música', MAX_NICHES)).toEqual(['Humor', 'Dança']);
  });
  it('sector é escolha única', () => {
    expect(toggleChoice(['Moda e vestuário'], 'Farmácia', 1)).toEqual(['Farmácia']);
  });
  it('o que a pessoa escreve fica com maiúscula e sem espaços a mais', () => {
    expect(ownLabel('  kizomba   de   rua ')).toBe('Kizomba de rua');
    expect(ownLabel('   ')).toBe('');
    expect(ownLabel('a'.repeat(60))).toHaveLength(40);
  });
});

describe('público declarado', () => {
  it('começa a zero — a audiência de alguém não se adivinha', () => {
    const audience = emptyAudience();
    expect(audienceEmpty(audience)).toBe(true);
    expect(audienceComplete(audience)).toBe(false);
    for (const group of ['gender', 'age', 'place'] as const) {
      expect(Object.keys(audience[group])).toEqual([...AUDIENCE_LABELS[group]]);
      expect(audienceSum(audience[group])).toBe(0);
    }
  });
  it('cada campo fica entre 0 e 100', () => {
    let audience = stepAudience(emptyAudience(), 'gender', 'Mulheres', -5);
    expect(audience.gender.Mulheres).toBe(0);
    audience = stepAudience(audience, 'gender', 'Mulheres', 140);
    expect(audience.gender.Mulheres).toBe(100);
  });
  it('só está completo quando os três grupos somam exactamente 100', () => {
    let audience = stepAudience(emptyAudience(), 'gender', 'Mulheres', 100);
    expect(audienceComplete(audience)).toBe(false);
    for (const label of AUDIENCE_LABELS.age) audience = stepAudience(audience, 'age', label, 20);
    expect(audienceComplete(audience)).toBe(false);
    audience = stepAudience(audience, 'place', 'Luanda', 100);
    expect(audienceComplete(audience)).toBe(true);
    expect(audienceEmpty(audience)).toBe(false);
  });
  it('99 e 101 continuam incompletos', () => {
    const base = (mulheres: number, homens: number) => {
      let audience = stepAudience(emptyAudience(), 'gender', 'Mulheres', mulheres);
      audience = stepAudience(audience, 'gender', 'Homens', homens);
      audience = stepAudience(audience, 'age', '18–24', 100);
      return stepAudience(audience, 'place', 'Luanda', 100);
    };
    expect(audienceComplete(base(99, 0))).toBe(false);
    expect(audienceComplete(base(100, 1))).toBe(false);
    expect(audienceComplete(base(70, 30))).toBe(true);
    expect(audienceNote(99)).toBe('soma 99% · tem de dar 100');
    expect(audienceNote(100)).toBe('soma 100%');
  });
  it('nada segue para o servidor enquanto um grupo estiver a meio', () => {
    const meio = stepAudience(emptyAudience(), 'gender', 'Mulheres', 60);
    expect(audiencePayload(meio)).toBeNull();
  });
  it('não muta o objecto que recebe', () => {
    const audience = emptyAudience();
    stepAudience(audience, 'age', '45+', 30);
    expect(audience.age['45+']).toBe(0);
  });
});

describe('destino do levantamento', () => {
  it('aceita um Express de nove dígitos a começar por 9', () => {
    expect(validPayoutTarget('express', '923000000', '')).toBe(true);
    expect(validPayoutTarget('express', '823000000', '')).toBe(false);
    expect(validPayoutTarget('express', '92300000', '')).toBe(false);
  });
  it('aceita um IBAN angolano com espaços e minúsculas', () => {
    expect(normalizeIban('ao06 0040 0000 0000 0001 0123 4')).toBe('AO06004000000000000101234');
    expect(validPayoutTarget('iban', '', 'ao06 0040 0000 0000 0001 0123 4')).toBe(true);
    expect(validPayoutTarget('iban', '', 'AO06 0040')).toBe(false);
    expect(validPayoutTarget('iban', '', 'PT50 0040 0000 0000 0001 0123 4')).toBe(false);
  });
  it('o número Express não serve de IBAN, nem o contrário', () => {
    expect(validPayoutTarget('iban', '923000000', '923000000')).toBe(false);
    expect(validPayoutTarget('express', 'AO06004000000000000101234', '')).toBe(false);
  });
});
