import { describe, expect, it } from 'vitest';
import { ApiError } from './api.js';
import {
  daysLeft,
  discountBadge,
  discountPct,
  minPromoPrice,
  promoErrorKey,
  promoPriceIssue,
} from './promo.js';

describe('promotions', () => {
  it('calcule la remise et le prix plancher (70 % maximum)', () => {
    expect(discountPct(750, 1000)).toBe(25);
    expect(minPromoPrice(1000)).toBe(300);
    expect(minPromoPrice(333)).toBe(100);
    expect(discountBadge(25)).toBe('−25 %');
  });
  it('valide le prix bradé comme l’API', () => {
    expect(promoPriceIssue(1000, 1000)).toBe('not_a_discount');
    expect(promoPriceIssue(0, 1000)).toBe('not_a_discount');
    expect(promoPriceIssue(299, 1000)).toBe('discount_too_deep');
    expect(promoPriceIssue(300, 1000)).toBeNull();
  });
  it('compte les jours restants', () => {
    const now = Date.parse('2026-12-07T10:00:00Z');
    expect(daysLeft('2026-12-09T09:00:00Z', now)).toBe(2);
    expect(daysLeft('2026-12-07T11:00:00Z', now)).toBe(1);
    expect(daysLeft('2026-12-06T11:00:00Z', now)).toBe(0);
  });
  it('traduit les erreurs de l’API', () => {
    expect(promoErrorKey(new ApiError(400, { error: 'not_a_discount' }))).toBe(
      'ppromo.errors.notADiscount',
    );
    expect(promoErrorKey(new ApiError(400, { error: 'discount_too_deep', maxPct: 70 }))).toBe(
      'ppromo.errors.tooDeep',
    );
    expect(promoErrorKey(new ApiError(409, { error: 'not_active' }))).toBe(
      'ppromo.errors.notActive',
    );
    expect(promoErrorKey(new ApiError(404, { error: 'not_found' }))).toBe('ppromo.errors.notFound');
    expect(promoErrorKey(new Error('réseau'))).toBe('ppromo.errors.generic');
  });
});
