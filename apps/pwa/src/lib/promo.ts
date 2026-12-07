import { ApiError } from './api.js';

/** Promotion en cours d'un produit (invendu bradé par le producteur). */
export interface Promo {
  /** Prix bradé, payé par l'acheteur. */
  pricePerKg: number;
  /** Prix catalogue habituel (à barrer). */
  regularPricePerKg: number;
  discountPct: number;
  until: string;
  note: string | null;
}

/** Remise maximale autorisée par l'API (prix bradé ≥ 30 % du prix catalogue). */
export const MAX_DISCOUNT_PCT = 70;
export const MAX_PROMO_DAYS = 14;
export const PROMO_NOTE_MAX = 80;

const DAY = 86_400_000;

/** Prix bradé le plus bas accepté par l'API pour un prix catalogue donné. */
export const minPromoPrice = (regular: number) => Math.ceil(regular * 0.3);

/** Remise en % (arrondie) d'un prix bradé par rapport au prix catalogue. */
export const discountPct = (price: number, regular: number) =>
  regular > 0 ? Math.round((1 - price / regular) * 100) : 0;

/** Validation locale, alignée sur les règles de l'API. */
export function promoPriceIssue(
  price: number,
  regular: number,
): 'not_a_discount' | 'discount_too_deep' | null {
  if (!(price > 0) || price >= regular) return 'not_a_discount';
  if (price < minPromoPrice(regular)) return 'discount_too_deep';
  return null;
}

/** Nombre de jours restants (arrondi au supérieur, 0 si terminé). */
export const daysLeft = (iso: string, now = Date.now()) =>
  Math.max(0, Math.ceil((new Date(iso).getTime() - now) / DAY));

/** Badge de remise, ex. −25 % (espace insécable avant le signe pour cent). */
const NBSP = String.fromCharCode(0xa0);
export const discountBadge = (pct: number) => `−${pct}${NBSP}%`;

/** Date courte en français : « 12 déc. ». */
export const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

/** Date du jour au format AAAA-MM-JJ (valeur max d'un champ date). */
export const todayIso = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Code d'erreur renvoyé par l'API (`{ error }`), ou null. */
export const apiErrorCode = (e: unknown): string | null =>
  e instanceof ApiError && e.body && typeof e.body === 'object' && 'error' in e.body
    ? String((e.body as { error: unknown }).error)
    : null;

/** Clé i18n du message d'erreur d'une promotion. */
export function promoErrorKey(e: unknown): string {
  const code = apiErrorCode(e);
  if (code === 'not_a_discount') return 'ppromo.errors.notADiscount';
  if (code === 'discount_too_deep') return 'ppromo.errors.tooDeep';
  if (code === 'not_active') return 'ppromo.errors.notActive';
  if (e instanceof ApiError && e.status === 404) return 'ppromo.errors.notFound';
  return 'ppromo.errors.generic';
}
