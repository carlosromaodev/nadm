import { beforeEach, describe, expect, it } from 'vitest';
import { readWatchProgress, saveWatchProgress } from './watch-progress';
describe('posição de reprodução local', () => {
  beforeEach(() => localStorage.clear());
  it('isola o progresso por utilizador e não guarda URLs de media', () => {
    const progress = { handle: 'criador', contentId: 'content', mediaId: 'media', seconds: 42, duration: 120, updatedAt: '2026-09-26' };
    saveWatchProgress('buyer', progress);
    expect(readWatchProgress('buyer')).toEqual(progress);
    expect(readWatchProgress('other')).toBeNull();
  });
  it('tolera metadados inválidos no navegador', () => {
    localStorage.setItem('nadm.watch:buyer', '{');
    expect(readWatchProgress('buyer')).toBeNull();
    localStorage.setItem('nadm.watch:buyer', JSON.stringify({ seconds: -1, duration: 0 }));
    expect(readWatchProgress('buyer')).toBeNull();
  });
});
