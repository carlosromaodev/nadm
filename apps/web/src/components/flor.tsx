import type { CSSProperties } from 'react';

/**
 * A flor da NaDM — o caminho vem de design/…/flor-path.txt, tal como o design
 * o desenha. É a marca, o carimbo de confiança e a filigrana dos painéis.
 */
const CAMINHO =
  'M0 -48.8C1.7 -48.8 3.4 -48.6 5.1 -48.3C6.8 -48.1 8.4 -47.8 10 -47.3C11.6 -46.7 13.7 -47.1 14.6 -45C15.5 -43 15.4 -38.6 15.2 -35C15 -31.3 12.3 -24.1 13.4 -23.2C14.6 -22.4 19.2 -28.1 22.1 -30C25.1 -31.9 28.9 -34.2 31.1 -34.5C33.4 -34.8 34.2 -33 35.5 -32C36.8 -30.9 38 -29.7 39.1 -28.4C40.2 -27.1 41.1 -25.7 42 -24.2C42.8 -22.8 43.6 -21.3 44.2 -19.7C44.8 -18.1 45.4 -16.5 45.6 -14.8C45.8 -13.2 46.7 -11.5 45.3 -9.7C44 -7.9 40.3 -5.8 37.5 -4.2C34.6 -2.6 28.7 -1.3 28.1 0C27.5 1.3 31.3 2.2 34.1 3.8C36.9 5.4 43.2 7.8 45.1 9.6C47.1 11.5 45.8 13.2 45.6 14.8C45.5 16.5 44.9 18.2 44.3 19.7C43.7 21.3 43 22.9 42.1 24.3C41.3 25.8 40.3 27.2 39.2 28.5C38.1 29.8 37 31.1 35.7 32.1C34.4 33.1 33.5 35 31.3 34.7C29.1 34.4 25.3 32.2 22.3 30.3C19.4 28.4 14.7 22.7 13.5 23.4C12.3 24.2 15.1 31.4 15.2 35C15.4 38.5 15.5 42.9 14.6 45C13.7 47 11.6 46.6 10 47.1C8.4 47.7 6.7 48.1 5.1 48.4C3.4 48.6 1.7 48.7 0 48.7C-1.7 48.7 -3.4 48.7 -5.1 48.4C-6.8 48.2 -8.4 47.8 -10 47.3C-11.6 46.7 -13.8 47.1 -14.6 45.1C-15.5 43 -15.4 38.6 -15.2 35C-15.1 31.4 -12.4 24.2 -13.5 23.5C-14.7 22.7 -19.4 28.4 -22.3 30.3C-25.3 32.2 -29.1 34.4 -31.3 34.7C-33.5 35 -34.4 33.1 -35.7 32.1C-37 31.1 -38.1 29.8 -39.2 28.5C-40.3 27.2 -41.3 25.8 -42.1 24.3C-43 22.9 -43.7 21.3 -44.3 19.7C-44.9 18.2 -45.5 16.5 -45.6 14.8C-45.8 13.2 -47.1 11.5 -45.2 9.6C-43.2 7.8 -36.9 5.4 -34.1 3.8C-31.2 2.2 -27.5 1.3 -28.1 0C-28.7 -1.3 -34.7 -2.6 -37.6 -4.2C-40.5 -5.8 -44 -7.9 -45.4 -9.7C-46.7 -11.5 -45.8 -13.2 -45.6 -14.8C-45.4 -16.5 -44.8 -18.1 -44.2 -19.7C-43.6 -21.3 -42.8 -22.8 -41.9 -24.2C-41.1 -25.6 -40.1 -27.1 -39 -28.3C-37.9 -29.6 -36.8 -30.9 -35.5 -32C-34.2 -33 -33.3 -34.8 -31.1 -34.5C-28.9 -34.2 -25.1 -31.9 -22.2 -30C-19.2 -28.1 -14.4 -22.1 -13.4 -23.2C-12.4 -24.4 -16 -33.3 -16.2 -36.9C-16.4 -40.5 -15.6 -43.2 -14.6 -44.9C-13.5 -46.6 -11.6 -46.5 -10 -47.1C-8.4 -47.7 -6.7 -48 -5.1 -48.3C-3.4 -48.6 -1.7 -48.8 0 -48.8Z';

export function Flor({
  className,
  fill = 'var(--color-lime)',
  style,
}: {
  className?: string;
  fill?: string;
  /** O design 6 faz a flor crescer com o valor do mimo — daí a medida solta. */
  style?: CSSProperties;
}) {
  return (
    <svg viewBox="-50 -50 100 100" className={className} style={style} aria-hidden="true">
      <path d={CAMINHO} fill={fill} />
    </svg>
  );
}

/**
 * A flor a girar é o **único** indicador de espera do sistema, e aparece só
 * quando dependemos de outra coisa: o banco, a rede, o vídeo. Nunca para
 * carregamentos rápidos da própria aplicação.
 */
export function FlorAGirar({
  className,
  fill = 'var(--color-lime)',
  legenda = 'A aguardar',
}: {
  className?: string;
  fill?: string;
  legenda?: string;
}) {
  return (
    <svg viewBox="-50 -50 100 100" className={className} role="status" aria-label={legenda}>
      <g className="anima-flor">
        <path d={CAMINHO} fill={fill} />
      </g>
    </svg>
  );
}
