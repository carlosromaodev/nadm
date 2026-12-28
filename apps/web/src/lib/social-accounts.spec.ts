import { describe, expect, it } from 'vitest';
import { formatFollowers, supportedSocialPlatforms, totalFollowers, validSocialHandle, type SocialAccount } from './social-accounts';
const account: SocialAccount = { platform: 'instagram', handle: 'creator', profileUrl: 'https://www.instagram.com/creator/', status: 'READY', followers: '0', collectedAt: '2026-09-27T10:00:00Z' };
describe('alcance social', () => {
  it('distingue zero seguidores de contagem indisponível', () => {
    expect(totalFollowers([])).toBeNull(); expect(totalFollowers([{ ...account, followers: null }])).toBeNull();
    expect(totalFollowers([account])).toBe(0n);
  });
  it('soma sem perder precisão e ignora redes desligadas', () => {
    expect(totalFollowers([{ ...account, followers: '9007199254740991' }, { ...account, platform: 'facebook', followers: '10' }, { ...account, platform: 'tiktok', status: 'DISCONNECTED', followers: '100' }])).toBe(9007199254741001n);
    expect(formatFollowers('1000000').replace(/\D/g, '')).toBe('1000000');
  });
  it('valida o @ com as mesmas regras do servidor para cada rede', () => {
    expect(validSocialHandle('instagram', '@a')).toBe(true); expect(validSocialHandle('tiktok', '@a_b')).toBe(true);
    expect(validSocialHandle('facebook', 'nasa')).toBe(true); expect(validSocialHandle('facebook', '@meu.nome')).toBe(true);
    expect(validSocialHandle('facebook', '')).toBe(false);
    for (const handle of ['https://www.instagram.com/test', 'a..b', 'name.', '@@name', 'a b', 'groups', 'a'.repeat(31)]) expect(validSocialHandle('instagram', handle)).toBe(false);
    expect(validSocialHandle('tiktok', 'a'.repeat(25))).toBe(false);
  });
  it('usa capacidades por rede e conserva compatibilidade com a resposta antiga', () => {
    expect(supportedSocialPlatforms({ available: true, supportedPlatforms: ['instagram'] })).toEqual(['instagram']);
    expect(supportedSocialPlatforms({ available: true })).toEqual(['instagram', 'tiktok', 'facebook']);
    expect(supportedSocialPlatforms({ available: false })).toEqual([]);
  });
});
