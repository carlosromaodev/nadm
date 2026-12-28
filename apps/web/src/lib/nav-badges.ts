'use client';

import { useEffect, useState } from 'react';

/**
 * As contagens que a barra de navegação mostra por cima de cada entrada (W2 e W3).
 *
 * O design desenha-as na barra lateral, e a barra lateral é renderizada em todas
 * as rotas — ir buscá-las ali obrigaria cada ecrã a pagar outra vez os pedidos
 * que o painel já faz. Em vez disso, quem **já tem** os dados publica-os aqui e a
 * barra limita-se a ler. Sem contagem publicada não se mostra número nenhum:
 * um zero inventado diria que não há nada à espera.
 */
export type NavBadges = Record<string, number>;

let current: NavBadges = {};
const listeners = new Set<(value: NavBadges) => void>();

/** Lê a última publicação. Exportado para teste; os ecrãs usam o hook. */
export function navBadges(): NavBadges {
  return current;
}

export function publishNavBadges(value: NavBadges) {
  const next: NavBadges = {};
  for (const [href, count] of Object.entries(value)) if (count > 0) next[href] = count;
  const same = Object.keys(next).length === Object.keys(current).length
    && Object.entries(next).every(([href, count]) => current[href] === count);
  if (same) return;
  current = next;
  for (const listener of listeners) listener(current);
}

/** Limpa as contagens ao sair do papel que as publicou. */
export function clearNavBadges() {
  publishNavBadges({});
}

export function useNavBadges(): NavBadges {
  const [value, setValue] = useState<NavBadges>(current);
  useEffect(() => {
    setValue(current);
    listeners.add(setValue);
    return () => { listeners.delete(setValue); };
  }, []);
  return value;
}
