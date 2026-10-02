import { clsx } from 'clsx';

interface KeypadProps {
  onDigit: (d: string) => void;
  onBackspace: () => void;
  /** Touche en bas à gauche : « * » (téléphone) ou vide (PIN/OTP). */
  leftKey?: string | null;
  disabled?: boolean;
}

/**
 * Clavier numérique intégré à l'écran (US-ONB-003) : touches ≥ 56 px, retour arrière rouge,
 * aucun clavier système. Réutilisé pour le PIN (US-AUTH-002).
 */
export function Keypad({ onDigit, onBackspace, leftKey = '*', disabled }: KeypadProps) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', leftKey ?? '', '0', '⌫'];
  return (
    <div className="grid grid-cols-3 gap-2" role="group" aria-label="Clavier numérique">
      {keys.map((k, i) => {
        const isBack = k === '⌫';
        const empty = k === '';
        return (
          <button
            key={i}
            type="button"
            disabled={disabled || empty}
            aria-label={isBack ? 'Effacer' : k}
            onClick={() => (isBack ? onBackspace() : k && onDigit(k))}
            className={clsx(
              'h-[60px] rounded-button text-title1 font-semibold transition-colors select-none touch-manipulation',
              empty && 'invisible',
              isBack
                ? 'bg-destructive-soft text-destructive active:bg-destructive/25'
                : 'bg-bg text-ink active:bg-black/10',
              'disabled:opacity-50',
            )}
          >
            {k}
          </button>
        );
      })}
    </div>
  );
}
