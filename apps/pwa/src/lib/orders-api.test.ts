import { describe, expect, it } from 'vitest';
import { isGuestPath } from './guest.js';
import { readyLabel, timeOf } from './orders-api.js';

describe('readyLabel (« prête vers »)', () => {
  const now = new Date(2026, 11, 13, 10, 0);
  it('l’heure seule le jour même', () => {
    const iso = new Date(2026, 11, 13, 14, 30).toISOString();
    expect(readyLabel(iso, now)).toBe(timeOf(iso));
  });
  it('le jour devant l’heure sinon', () => {
    const iso = new Date(2026, 11, 14, 9, 0).toISOString();
    expect(readyLabel(iso, now)).toBe(`14 déc. ${timeOf(iso)}`);
  });
});

describe('lien SMS de confirmation (paiement à la livraison)', () => {
  it('s’ouvre sans compte, et seulement sous la forme /c/<jeton>', () => {
    expect(isGuestPath('/c/3f2b.abcDEF_-123')).toBe(true);
    expect(isGuestPath('/c/')).toBe(false);
    expect(isGuestPath('/c/a/b')).toBe(false);
  });
});
