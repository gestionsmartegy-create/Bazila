import type { ProductCategory } from '@bazila/shared';
import { api } from './api.js';
import { getAccessToken } from './session.js';

const auth = () => ({ Authorization: `Bearer ${getAccessToken() ?? ''}` });

export type StockLevel = 'ok' | 'low' | 'critical' | 'out';
export type Freshness = 'fresh' | 'soon' | 'overdue';
export interface StockAlert {
  kind: 'out' | 'below_min' | 'overdue' | 'sell_soon';
  message: string;
}
export interface StockLineDto {
  key: string;
  productName: string;
  category: ProductCategory;
  stockKg: number;
  capacityKg: number;
  lastPricePerKg: number | null;
  /** Seuil minimum : en dessous, alerte et notification automatiques. */
  minKg: number;
  level: StockLevel;
  missingKg: number;
  harvestedAt: string | null;
  /** Délai d'écoulement après récolte (jours) ; null = délai par défaut de la catégorie. */
  sellWithinDays: number | null;
  sellBy: string | null;
  freshness: Freshness | null;
  daysLeft: number | null;
  alerts: StockAlert[];
  updatedAt: string;
}
export interface SaleResult {
  id: string;
  totalFcfa: number;
  items: {
    key: string;
    productName: string;
    qtyKg: number;
    pricePerKg: number;
    lineTotalFcfa: number;
  }[];
  method: 'cash' | 'wave' | 'orange_money';
  createdAt: string;
  paymentQr: string | null;
}
export interface DayReport {
  date: string;
  kiosk: string;
  ordersHandled: number;
  revenueFcfa: number;
  clientsServed: number;
  ratingOfDay: number | null;
  topProducts: { productName: string; category: ProductCategory; kg: number; fcfa: number }[];
  commission: { percent: number; amountFcfa: number; baseFcfa: number };
  pickupsFcfa: number;
  adjustments: { key: string; deltaKg: number; note: string | null; at: string }[];
  sales: { id: string; totalFcfa: number; method: string; items: string; at: string }[];
}

export const getStock = () =>
  api<{ items: StockLineDto[]; alerts: number }>('/v1/me/franchise/stock', { headers: auth() });
export const addStockLine = (body: {
  productName: string;
  category: ProductCategory;
  stockKg: number;
  capacityKg: number;
  minKg?: number;
  harvestedAt?: string;
  sellWithinDays?: number;
}) => api<StockLineDto>('/v1/me/franchise/stock', { json: body, headers: auth() });
export const updateStockLine = (
  key: string,
  body: { capacityKg?: number; minKg?: number; sellWithinDays?: number | null },
) =>
  api<StockLineDto>(`/v1/me/franchise/stock/${encodeURIComponent(key)}`, {
    method: 'PATCH',
    json: body,
    headers: auth(),
  });
/** Ajustement tracé ; `harvestedAt` pour une réception (variation positive). */
export const adjustStock = (key: string, deltaKg: number, note: string, harvestedAt?: string) =>
  api<StockLineDto>(`/v1/me/franchise/stock/${encodeURIComponent(key)}/adjust`, {
    json: harvestedAt ? { deltaKg, note, harvestedAt } : { deltaKg, note },
    headers: auth(),
  });
export const createSale = (body: {
  items: { key: string; qtyKg: number; pricePerKg: number }[];
  method: 'cash' | 'wave' | 'orange_money';
  customerPhone?: string;
}) => api<SaleResult>('/v1/me/franchise/sales', { json: body, headers: auth() });
export const getReport = (date?: string) =>
  api<DayReport>(`/v1/me/franchise/report${date ? `?date=${date}` : ''}`, { headers: auth() });

export const LEVEL_LABEL: Record<StockLevel, string> = {
  ok: '',
  low: 'Bas',
  critical: 'Sous le seuil',
  out: 'Rupture',
};
export const LEVEL_CLASS: Record<StockLevel, string> = {
  ok: 'bg-primary',
  low: 'bg-gold',
  critical: 'bg-destructive',
  out: 'bg-destructive',
};
export const LEVEL_BADGE: Record<StockLevel, string> = {
  ok: '',
  low: 'bg-gold-soft text-ink',
  critical: 'bg-destructive-soft text-destructive',
  out: 'bg-destructive text-white',
};
export const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const FRESHNESS_LABEL: Record<Freshness, string> = {
  fresh: '',
  soon: 'À écouler vite',
  overdue: 'Délai dépassé',
};
export const FRESHNESS_BADGE: Record<Freshness, string> = {
  fresh: '',
  soon: 'bg-gold-soft text-ink',
  overdue: 'bg-destructive-soft text-destructive',
};
