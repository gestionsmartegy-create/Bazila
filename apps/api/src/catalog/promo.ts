import type { ProductRecord } from './repo.js';

/** Promotion en cours d'un produit (invendu bradé par le producteur), ou null. */
export const activePromo = (p: ProductRecord, now = new Date()) => {
  if (
    p.promoPricePerKg == null ||
    !p.promoUntil ||
    p.promoUntil <= now ||
    p.promoPricePerKg >= p.pricePerKg
  )
    return null;
  return {
    pricePerKg: p.promoPricePerKg,
    regularPricePerKg: p.pricePerKg,
    discountPct: Math.round((1 - p.promoPricePerKg / p.pricePerKg) * 100),
    until: p.promoUntil,
    note: p.promoNote ?? null,
  };
};

/** Prix appliqué au panier : prix bradé si une promotion est en cours, sinon prix catalogue. */
export const effectivePrice = (p: ProductRecord, now = new Date()) =>
  activePromo(p, now)?.pricePerKg ?? p.pricePerKg;

export const promoDto = (p: ProductRecord) => {
  const a = activePromo(p);
  return a
    ? {
        pricePerKg: a.pricePerKg,
        regularPricePerKg: a.regularPricePerKg,
        discountPct: a.discountPct,
        until: a.until.toISOString(),
        note: a.note,
      }
    : null;
};
