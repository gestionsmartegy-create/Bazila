import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Lien de confirmation envoyé par SMS à l'acheteur d'une commande payée à la livraison : il confirme
 * la réception sans se connecter. Le jeton = id de commande + signature HMAC (non devinable) ;
 * il ne donne accès qu'au résumé de la commande et au bouton de confirmation.
 */
const sign = (orderId: string, secret: string) =>
  createHmac('sha256', `cash-confirm:${secret}`).update(orderId).digest('base64url').slice(0, 22);

export const cashConfirmToken = (orderId: string, secret: string) =>
  `${orderId}.${sign(orderId, secret)}`;

export const cashConfirmLink = (pwaUrl: string, orderId: string, secret: string) =>
  `${pwaUrl.replace(/\/$/, '')}/c/${cashConfirmToken(orderId, secret)}`;

/** Id de commande du jeton, ou null si la signature ne correspond pas. */
export function readCashConfirmToken(token: string, secret: string): string | null {
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return null;
  const orderId = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(sign(orderId, secret));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return orderId;
}
