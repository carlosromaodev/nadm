'use client';

import { useState, type CSSProperties } from 'react';
import { Icon } from './icon';
import { Flor } from './flor';
import { useLocalSelection } from '@/lib/viewer-data';

/**
 * As sete fagulhas do design 6, cada uma com o seu sentido e o seu atraso. Não
 * são simétricas de propósito: um rebentamento regular parece um relógio.
 */
const SPARKS: [number, number, number][] = [
  [-26, -30, 0], [24, -32, 0.03], [-34, 4, 0.05], [34, 2, 0.02], [-14, -44, 0.07], [14, -46, 0.04], [0, -38, 0.06],
];

/** A personal reaction, shared by the feed and publication, without invented totals. */
export function ContentLike({ contentId, compact = false }: { contentId: string; compact?: boolean }) {
  const liked = useLocalSelection('liked-content');
  const selected = liked.values.includes(contentId);
  const [pulse, setPulse] = useState(0);
  const celebrating = selected && pulse > 0;

  return <button type="button" data-content-id={contentId} className={`content-like ${compact ? 'compact' : ''}`} aria-label={selected ? 'Retirar gosto' : 'Gostar'} aria-pressed={selected} onClick={() => { liked.toggle(contentId); setPulse(value => value + 1); }}>
    {celebrating && <span key={`effects:${pulse}`} className="like-effects" aria-hidden="true"><span className="like-wave" />{SPARKS.map(([dx, dy, delay]) => <Flor key={`${dx}:${dy}`} className="like-spark" style={{ '--dx': dx + 'px', '--dy': dy + 'px', animationDelay: delay + 's' } as CSSProperties} />)}<span className="like-plus-one">+1</span></span>}
    <span key={pulse} className={`like-glyph ${celebrating ? 'reacted' : ''}`} aria-hidden="true">
      <Icon name="sparkle" className="size-[17px]" fill={selected ? 'currentColor' : 'none'} />
    </span>
    {!compact && <span key={`label:${pulse}`} className={`like-label ${celebrating ? 'reacted' : ''}`}>{selected ? 'Gostaste' : 'Gostar'}</span>}
    {liked.storageError && <span className="sr-only" role="status">Não foi possível guardar o gosto neste dispositivo.</span>}
  </button>;
}
