import { useEffect, useState } from 'react';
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
  useEffect(() => {
    if (pin.length === length) {
      const id = setTimeout(() => onComplete(pin), 80);
      return () => clearTimeout(id);
    }
  }, [pin, length, onComplete]);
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
