import { formatFcfa } from '@bazila/shared';

interface Props {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  label: string;
}

/** Sélecteur de prix au kilo par pas de 5 FCFA (principe « +/− plutôt que clavier »). */
export function PriceStepper({ value, onChange, step = 5, min = 5, label }: Props) {
  return (
    <div
      className="flex items-center gap-2 rounded-card bg-bg px-2 py-1.5"
      role="group"
      aria-label={label}
    >
      <button
        type="button"
        aria-label="−"
        className="h-10 w-10 rounded-pill bg-surface text-title2"
        onClick={() => onChange(Math.max(min, value - step))}
      >
        −
      </button>
      <span className="min-w-[110px] text-center text-body font-bold tabular-nums">
        {formatFcfa(value, false)}{' '}
        <span className="text-caption font-semibold text-ink-secondary">FCFA/kg</span>
      </span>
      <button
        type="button"
        aria-label="+"
        className="h-10 w-10 rounded-pill bg-surface text-title2"
        onClick={() => onChange(value + step)}
      >
        +
      </button>
    </div>
  );
}
