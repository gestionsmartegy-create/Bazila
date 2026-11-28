// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PinPad } from './PinPad.js';

afterEach(() => vi.useRealTimers());

/** Reproduit l'écran « Bon retour » : `onComplete` recréé à chaque rendu, état qui change après envoi. */
function Host({ onSubmit }: { onSubmit: (p: string) => void }) {
  const [pending, setPending] = useState(false);
  return (
    <PinPad
      disabled={pending}
      onComplete={(p) => {
        onSubmit(p);
        setPending(true);
      }}
    />
  );
}

describe('PinPad', () => {
  it('envoie le PIN une seule fois même si le parent change de rendu', () => {
    vi.useFakeTimers();
    const onSubmit = vi.fn();
    render(<Host onSubmit={onSubmit} />);
    for (const d of '258014') fireEvent.click(screen.getByRole('button', { name: d }));
    // plusieurs tours : chaque rendu du parent pouvait reprogrammer un envoi
    for (let i = 0; i < 5; i++) act(() => void vi.advanceTimersByTime(200));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith('258014');
  });
});
