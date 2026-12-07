import type { ProductCategory } from '@bazila/shared';
import type { StockLine } from './repo.js';

const DAY = 86_400_000;

/** Délai d'écoulement par défaut après la récolte, par catégorie (jours). */
export const DEFAULT_SELL_WITHIN_DAYS: Record<ProductCategory, number> = {
  fruits: 5,
  legumes: 7,
  tubercules: 21,
  epices: 60,
  legumineuses: 90,
  cereales: 120,
};

export type StockLevel = 'ok' | 'low' | 'critical' | 'out';

/**
 * Niveau d'une ligne de stock :
 * - rupture : plus rien ;
 * - critique : sous le seuil minimum fixé pour ce produit (alerte automatique) ;
 * - bas : moins d'un quart de la capacité.
 */
export const levelOf = (s: Pick<StockLine, 'stockKg' | 'minKg' | 'capacityKg'>): StockLevel => {
  if (s.stockKg <= 0) return 'out';
  if (s.stockKg < s.minKg) return 'critical';
  const r = s.capacityKg > 0 ? s.stockKg / s.capacityKg : 1;
  return r < 0.25 ? 'low' : 'ok';
};

export type Freshness = 'fresh' | 'soon' | 'overdue';

/** Périssables : le lot doit être écoulé avant récolte + délai ; « bientôt » dans les 48 dernières heures. */
export const freshnessOf = (
  s: Pick<StockLine, 'stockKg' | 'harvestedAt' | 'sellWithinDays' | 'category'>,
  now = Date.now(),
): { state: Freshness; sellBy: Date; daysLeft: number } | null => {
  if (!s.harvestedAt || s.stockKg <= 0) return null;
  const days = s.sellWithinDays ?? DEFAULT_SELL_WITHIN_DAYS[s.category];
  const sellBy = new Date(s.harvestedAt.getTime() + days * DAY);
  const daysLeft = Math.ceil((sellBy.getTime() - now) / DAY);
  const state: Freshness = sellBy.getTime() <= now ? 'overdue' : daysLeft <= 2 ? 'soon' : 'fresh';
  return { state, sellBy, daysLeft };
};

export interface StockAlert {
  kind: 'out' | 'below_min' | 'overdue' | 'sell_soon';
  message: string;
}

/** Alertes d'une ligne, dans l'ordre d'urgence. */
export const alertsOf = (s: StockLine, now = Date.now()): StockAlert[] => {
  const out: StockAlert[] = [];
  const level = levelOf(s);
  if (level === 'out') out.push({ kind: 'out', message: `${s.productName} : rupture de stock` });
  else if (level === 'critical')
    out.push({
      kind: 'below_min',
      message: `${s.productName} : ${s.stockKg} kg, sous le seuil de ${s.minKg} kg`,
    });
  const f = freshnessOf(s, now);
  if (f?.state === 'overdue')
    out.push({
      kind: 'overdue',
      message: `${s.productName} : lot récolté il y a plus de ${s.sellWithinDays ?? DEFAULT_SELL_WITHIN_DAYS[s.category]} jours, non écoulé`,
    });
  else if (f?.state === 'soon')
    out.push({
      kind: 'sell_soon',
      message: `${s.productName} : à écouler sous ${f.daysLeft} jour${f.daysLeft > 1 ? 's' : ''}`,
    });
  return out;
};
