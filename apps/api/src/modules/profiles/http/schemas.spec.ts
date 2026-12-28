import { describe, expect, it } from 'vitest';
import { createOfferSchema, updateOfferSchema, updateProfileSchema } from './schemas';

describe('profile HTTP schemas', () => {
  it('não aceita owner, handle nem preço como número JSON', () => {
    expect(updateProfileSchema.safeParse({ userId: 'outsider' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ handle: 'other' }).success).toBe(false);
    expect(updateOfferSchema.safeParse({ priceMinor: 5000 }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ availabilityStatus: 'NO_SLOTS' }).success).toBe(false);
  });
  it('não aceita controlos de acesso arbitrários nem agenda mal formada', () => {
    expect(updateProfileSchema.safeParse({ settings: { pro: true } }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ settings: { agenda: { days: [1, 1], startTime: '25:00', endTime: '19:00', slotsPerDay: 1 } } }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ settings: { tabOrder: ['content', 'content', 'offers'] } }).success).toBe(false);
  });
  it('aceita até três nichos, sem repetidos', () => {
    expect(updateProfileSchema.safeParse({ settings: { niches: ['Moda', 'Humor', 'Kizomba de rua'] } }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ settings: { niches: ['Moda', 'Humor', 'Música', 'Dança'] } }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ settings: { niches: ['Moda', 'Moda'] } }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ settings: { niches: ['a'] } }).success).toBe(false);
  });
  it('só aceita público declarado com as três repartições a somar 100', () => {
    const publico = {
      gender: { Mulheres: 70, Homens: 28, 'Outro ou não indicado': 2 },
      age: { '13–17': 8, '18–24': 34, '25–34': 38, '35–44': 14, '45+': 6 },
      place: { Luanda: 64, Benguela: 14, Huíla: 8, 'Outras províncias': 10, 'Fora de Angola': 4 },
    };
    expect(updateProfileSchema.safeParse({ settings: { audience: publico } }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ settings: { audience: null } }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ settings: { audience: { ...publico, gender: { Mulheres: 70, Homens: 20, 'Outro ou não indicado': 2 } } } }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ settings: { audience: { gender: publico.gender } } }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ settings: { audience: { ...publico, place: { ...publico.place, Lubango: 0 } } } }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ settings: { audience: { ...publico, age: { ...publico.age, '45+': 6.5, '35–44': 13.5 } } } }).success).toBe(false);
  });
  it('não activa conteúdo ou assinaturas sem a respectiva implementação', () => {
    expect(createOfferSchema.safeParse({ title: 'Membros', priceMinor: '10000', slaHours: 24, kind: 'MEMBERSHIP' }).success).toBe(false);
  });
});
