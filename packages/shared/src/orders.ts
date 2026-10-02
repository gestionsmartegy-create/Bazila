import { z } from 'zod';

/** Cycle de vie d'une commande, commun aux parcours Acheteur, Producteur et Franchisé. */
export const OrderStatus = z.enum([
  'pending_payment',
  'confirmed',
  'preparing',
  'in_transit',
  'ready_for_pickup',
  'delivered',
  'picked_up',
  'cancelled',
  'disputed',
]);
export type OrderStatus = z.infer<typeof OrderStatus>;

export const FulfilmentMode = z.enum(['delivery', 'pickup']);
export type FulfilmentMode = z.infer<typeof FulfilmentMode>;

/** Moyens de paiement. Wave et espèces au MVP ; les autres en P2 (ADR 002, US-ACH-013). */
export const PaymentMethod = z.enum(['wave', 'cash_on_delivery', 'orange_money', 'free_money']);
export type PaymentMethod = z.infer<typeof PaymentMethod>;
export const MVP_PAYMENT_METHODS: readonly PaymentMethod[] = ['wave', 'cash_on_delivery'];

export const OfferStatus = z.enum(['open', 'countered', 'accepted', 'refused', 'expired']);
export type OfferStatus = z.infer<typeof OfferStatus>;

/** Référence lisible d'une commande : BZ-2847 (maquettes). */
export const OrderReference = z.string().regex(/^BZ-\d{4,}$/);
