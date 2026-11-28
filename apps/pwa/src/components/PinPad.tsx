import { useEffect, useRef, useState } from 'react';
import { Keypad } from './Keypad.js';

interface Props {
  length?: number;
  disabled?: boolean;
  /** Vide la saisie quand cette valeur change (après une erreur). */
  resetKey?: number;
  onComplete: (pin: string) => void;
}

/** Saisie de PIN : points qui se remplissent + clavier intégré (US-AUTH-002). */
export function PinPad({ length = 6, disabled, resetKey = 0, onComplete }: Props) {
  const [pin, setPin] = useState('');
  useEffect(() => setPin(''), [resetKey]);
  // Les appelants passent souvent une fonction recréée à chaque rendu (ex. `mutation.mutate`) :
  // en dépendre relançait le minuteur à chaque changement d'état et envoyait le PIN 2 à 3 fois
  // (connexions multiples, essais consommés, session effacée → page blanche sur iOS).
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  useEffect(() => {
    if (pin.length !== length) return;
    const id = setTimeout(() => onCompleteRef.current(pin), 80);
    return () => clearTimeout(id);
  }, [pin, length]);
  return (
    <div className="flex flex-col gap-7">
      <div className="flex justify-center gap-4" aria-label="Code PIN" role="status">
        {Array.from({ length }, (_, i) => (
          <span
            key={i}
            className={`h-4 w-4 rounded-pill transition-colors ${i < pin.length ? 'bg-primary' : 'bg-black/15'}`}
          />
        ))}
      </div>
      <Keypad
        leftKey={null}
        disabled={disabled ?? false}
        onDigit={(d) => setPin((p) => (p.length < length ? p + d : p))}
        onBackspace={() => setPin((p) => p.slice(0, -1))}
      />
    </div>
  );
}
