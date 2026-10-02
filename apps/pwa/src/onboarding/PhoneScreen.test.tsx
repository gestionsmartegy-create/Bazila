import { describe, expect, it } from 'vitest';
import { formatNational, isValidNational } from './PhoneScreen.js';

describe('PhoneScreen helpers', () => {
  it('affiche le masque 7X XXX XX XX au fil de la saisie', () => {
    expect(formatNational('')).toBe('7X XXX XX XX');
    expect(formatNational('771')).toBe('77 1XX XX XX');
    expect(formatNational('771234567')).toBe('77 123 45 67');
  });
  it('valide 9 chiffres commençant par 7', () => {
    expect(isValidNational('771234567')).toBe(true);
    expect(isValidNational('331234567')).toBe(false);
    expect(isValidNational('77123456')).toBe(false);
  });
});
