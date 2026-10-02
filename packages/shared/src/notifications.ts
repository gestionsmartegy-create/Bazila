import { z } from 'zod';

/** Types d'événements notifiables (US-PROF-005). Les SMS de paiement ne peuvent pas être désactivés. */
export const NOTIFICATION_EVENTS = [
  {
    key: 'offer_received',
    group: 'sales',
    label: 'Nouvelle offre reçue',
    hint: 'Quand un acheteur propose un prix',
  },
  { key: 'offer_accepted', group: 'sales', label: 'Offre acceptée', hint: 'Confirmation de vente' },
  { key: 'order_confirmed', group: 'orders', label: 'Commande confirmée', hint: null },
  { key: 'delivery_en_route', group: 'orders', label: 'Livraison en route', hint: null },
  {
    key: 'payment',
    group: 'orders',
    label: 'Paiement reçu / effectué',
    hint: 'SMS toujours envoyé (sécurité)',
    smsLocked: true,
  },
  {
    key: 'market_alert',
    group: 'market',
    label: 'Alerte prix du marché',
    hint: 'Variations importantes',
  },
  { key: 'news', group: 'market', label: 'Actualités BAZILA', hint: null },
] as const;
export type NotificationEventKey = (typeof NOTIFICATION_EVENTS)[number]['key'];

export const NOTIFICATION_GROUPS: Record<'sales' | 'orders' | 'market', string> = {
  sales: 'Ventes & Offres',
  orders: 'Commandes & Livraisons',
  market: 'BAZILA & Marché',
};

const Channel = z.object({ push: z.boolean(), sms: z.boolean() });
export const NotificationPrefs = z.object({
  enabled: z.boolean().default(true),
  events: z.record(z.string(), Channel).default({}),
});
export type NotificationPrefs = z.infer<typeof NotificationPrefs>;

export function defaultNotificationPrefs(): NotificationPrefs {
  return {
    enabled: true,
    events: Object.fromEntries(NOTIFICATION_EVENTS.map((e) => [e.key, { push: true, sms: true }])),
  };
}

/** Applique les règles : SMS de paiement verrouillé à vrai. */
export function normalizePrefs(p: NotificationPrefs): NotificationPrefs {
  const events = { ...defaultNotificationPrefs().events, ...p.events };
  for (const e of NOTIFICATION_EVENTS)
    if ('smsLocked' in e && e.smsLocked) events[e.key] = { ...events[e.key]!, sms: true };
  return { enabled: p.enabled, events };
}
