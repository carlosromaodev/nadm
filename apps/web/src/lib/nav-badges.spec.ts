import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearNavBadges, navBadges, publishNavBadges, useNavBadges } from './nav-badges';

describe('contagens da barra lateral', () => {
  beforeEach(() => clearNavBadges());

  it('guarda só o que tem alguém à espera', () => {
    publishNavBadges({ '/estudio/caixa': 6, '/estudio/ofertas': 0 });
    expect(navBadges()).toEqual({ '/estudio/caixa': 6 });
  });

  it('a barra recebe o que o painel publica, sem ir buscar nada', () => {
    const { result } = renderHook(() => useNavBadges());
    expect(result.current).toEqual({});
    act(() => publishNavBadges({ '/estudio/caixa': 3 }));
    expect(result.current).toEqual({ '/estudio/caixa': 3 });
  });

  it('uma contagem que desce a zero desaparece em vez de mostrar zero', () => {
    const { result } = renderHook(() => useNavBadges());
    act(() => publishNavBadges({ '/estudio/caixa': 1 }));
    act(() => publishNavBadges({ '/estudio/caixa': 0 }));
    expect(result.current).toEqual({});
  });

  it('sair do papel limpa as contagens em vez de as deixar penduradas', () => {
    const { result } = renderHook(() => useNavBadges());
    act(() => publishNavBadges({ '/marca/caixa': 2 }));
    act(() => clearNavBadges());
    expect(result.current).toEqual({});
  });
});
