import type { SVGProps } from 'react';

/**
 * Marque BAZILA : triangle formé de trois paires de barres (symétrie de rotation d'ordre 3).
 * Source : docs/design/brand/bazila-mark.svg. Hérite de `currentColor`.
 */
export function BrandMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 1000 1000" role="img" aria-label="BAZILA" fill="currentColor" {...props}>
      <defs>
        <g id="bz-pair" stroke="currentColor" strokeWidth="12" strokeLinejoin="round">
          <polygon points="466,753 854,753 814,683 506,683" />
          <polygon points="511,647 785,647 745,577 551,577" />
        </g>
      </defs>
      <use href="#bz-pair" />
      <use href="#bz-pair" transform="rotate(-120 500 540)" />
      <use href="#bz-pair" transform="rotate(-240 500 540)" />
    </svg>
  );
}
