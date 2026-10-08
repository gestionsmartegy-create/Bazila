import { describe, expect, it } from 'vitest';
import { ago, fcfa, initials, millions, pct } from './format';

describe('formats de la console', () => {
  it('montants en FCFA et en millions', () => {
    expect(fcfa(482500).replace(/\s/g, ' ')).toBe('482 500 FCFA');
    expect(millions(48_250_000)).toBe('48,25 M');
    expect(millions(51_350).replace(/\s/g, ' ')).toBe('51 350');
  });
  it('variation signée, absente', () => {
    expect(pct(12.8)).toBe('+12,8 %');
    expect(pct(-3)).toBe('-3 %');
    expect(pct(null)).toBe('—');
  });
  it('ancienneté et initiales', () => {
    const now = Date.parse('2026-10-07T12:00:00Z');
    expect(ago('2026-10-07T11:42:00Z', now)).toBe('Il y a 18 min');
    expect(ago('2026-10-07T09:55:00Z', now)).toBe('Il y a 2 h 05');
    expect(initials('Coopérative Keur Samba')).toBe('CK');
  });
});
