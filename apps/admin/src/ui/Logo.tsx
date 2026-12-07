/** Logo BAZILA (trois paires de sillons), repris du favicon. */
export function Logo({ className = 'h-7 w-7' }: { className?: string }) {
  const pair = (
    <g>
      <polygon points="466,753 854,753 814,683 506,683" />
      <polygon points="511,647 785,647 745,577 551,577" />
    </g>
  );
  return (
    <svg viewBox="130 170 740 740" className={className} aria-hidden fill="currentColor">
      {pair}
      <g transform="rotate(-120 500 540)">{pair}</g>
      <g transform="rotate(-240 500 540)">{pair}</g>
    </svg>
  );
}

/** Logo + nom, pour l'en-tête du menu. */
export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ink text-[#3DDC84] shadow-sm">
        <Logo className="h-5 w-5" />
      </span>
      {!compact && <span className="text-[18px] font-bold tracking-tight text-ink">BAZILA</span>}
    </span>
  );
}
