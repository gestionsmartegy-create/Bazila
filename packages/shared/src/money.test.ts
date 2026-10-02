import { describe, expect, it } from 'vitest';
import { applyCommission, formatFcfa } from './money.js';
import { maskPhone, SenegalMobile, toE164Senegal } from './phone.js';

describe('money', () => {
  it('formate avec séparateur de milliers et unité', () => {
    expect(formatFcfa(175000)).toBe('175 000 FCFA');
    expect(formatFcfa(7500, false)).toBe('7 500');
  });
  it('applique la commission BAZILA de 5 % comme sur la maquette « Vérifier et publier »', () => {
    expect(applyCommission(25000, 5)).toEqual({ commission: 1250, net: 23750 });
  });
});

describe('phone', () => {
  it('accepte un mobile sénégalais et rejette le reste', () => {
    expect(SenegalMobile.parse('+221 77 123 45 67')).toBe('+221771234567');
    expect(SenegalMobile.safeParse('+221331234567').success).toBe(false);
  });
  it('normalise et masque', () => {
    expect(toE164Senegal('77 123 45 67')).toBe('+221771234567');
    expect(maskPhone('+221771234567')).toBe('+221 77 XXX XX XX');
  });
});
