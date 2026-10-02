import { z } from 'zod';

/** Montant en francs CFA, entier, jamais de décimales (XOF n'a pas de centimes). */
export const Fcfa = z.number().int().nonnegative();
export type Fcfa = z.infer<typeof Fcfa>;

/** Prix au kilo en FCFA, entier strictement positif. */
export const PricePerKg = z.number().int().positive();

/** Quantité en kilogrammes, entier strictement positif. */
export const Kg = z.number().int().positive();

/** « 175 000 FCFA » : espace insécable fine comme séparateur de milliers, comme sur les maquettes. */
export function formatFcfa(amount: number, withUnit = true): string {
  const s = Math.round(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
  return withUnit ? `${s}\u00a0FCFA` : s;
}

/** Commission appliquée à un montant, arrondie au franc. */
export function applyCommission(
  amount: number,
  ratePercent: number,
): { commission: number; net: number } {
  const commission = Math.round((amount * ratePercent) / 100);
  return { commission, net: amount - commission };
}
