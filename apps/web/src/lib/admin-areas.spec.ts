import { describe, expect, it } from 'vitest';
import { ADMIN_AREAS, ADMIN_GROUPS, ADMIN_ROLES, adminArea, adminGroups } from './admin-areas';

describe('catálogo da consola', () => {
  it('tem os trinta ecrãs do desenho, sem chaves repetidas', () => {
    expect(ADMIN_AREAS).toHaveLength(30);
    expect(new Set(ADMIN_AREAS.map(area => area.key)).size).toBe(30);
  });

  it('cada ecrã pertence a um dos sete grupos, e nenhum grupo fica vazio', () => {
    const nomes = ADMIN_GROUPS.map(group => group.nome);
    expect(ADMIN_AREAS.every(area => nomes.includes(area.grupo))).toBe(true);
    expect(adminGroups().every(group => group.areas.length > 0)).toBe(true);
  });

  it('a ordem dos grupos é a do desenho e começa no posto', () => {
    expect(adminGroups()[0].areas[0].key).toBe('posto');
    expect(adminArea(null).key).toBe('posto');
    expect(adminArea('inexistente').key).toBe('posto');
    expect(adminArea('carteiras').nome).toBe('Carteiras');
  });

  it('o que não está ligado diz o que falta, e o que está ligado diz de onde lê', () => {
    for (const area of ADMIN_AREAS) {
      if (area.estado === 'ligado') expect(area.fonte, area.key).toBeTruthy();
      else expect(area.falta, area.key).toBeTruthy();
    }
  });

  it('os nove papéis do desenho ficam como especificação, sem filtrar nada', () => {
    expect(ADMIN_ROLES).toHaveLength(9);
    // Nenhuma área declara papéis: a autorização é do servidor, que só tem ADMIN.
    expect(ADMIN_AREAS.every(area => !('papeis' in area))).toBe(true);
  });
});
