import type { ProductCategory } from '@bazila/shared';
import { api } from './api.js';
import { getAccessToken } from './session.js';

const auth = () => ({ Authorization: `Bearer ${getAccessToken() ?? ''}` });

export interface MarketPriceDto {
  productName: string;
  searchName: string;
  category: ProductCategory;
  pricePerKg: number;
  trendPct: number;
  source: string;
  updatedAt: string;
  followed: boolean;
}
export interface MarketDto {
  headline: { productName: string; pricePerKg: number; trendPct: number } | null;
  items: MarketPriceDto[];
  source: string | null;
  updatedAt: string | null;
  oversupply: {
    productName: string;
    key: string;
    region: string | null;
    totalKg: number;
    thresholdKg: number;
  } | null;
}
export interface PriceAlertDto {
  id: string;
  searchName: string;
  productName: string;
  thresholdPricePerKg: number;
  active: boolean;
  currentPricePerKg: number | null;
  triggered: boolean;
  createdAt: string;
}
export type LabelStepKey = 'kyc' | 'sales' | 'rating' | 'training' | 'inspection' | 'final';
export interface LabelDto {
  certified: boolean;
  progressPct: number;
  steps: {
    key: LabelStepKey;
    done: boolean;
    current: boolean;
    progressPct?: number;
    detail?:
      | { module: number; total: number }
      | { count: number; min: number }
      | { rating: number | null; min: number };
  }[];
}

export const getMarket = () => api<MarketDto>('/v1/market/prices', { headers: auth() });
export const getAlerts = () =>
  api<{ items: PriceAlertDto[] }>('/v1/me/price-alerts', { headers: auth() }).then((r) => r.items);
export const createAlert = (body: { searchName: string; thresholdPricePerKg: number }) =>
  api<PriceAlertDto>('/v1/me/price-alerts', { json: body, headers: auth() });
export const toggleAlert = (id: string, active: boolean) =>
  api<PriceAlertDto>(`/v1/me/price-alerts/${id}`, {
    method: 'PATCH',
    json: { active },
    headers: auth(),
  });
export const deleteAlert = (id: string) =>
  api<void>(`/v1/me/price-alerts/${id}`, { method: 'DELETE', headers: auth() });
export const getLabel = () => api<LabelDto>('/v1/me/producer/label', { headers: auth() });
export const nextTrainingModule = () =>
  api<LabelDto>('/v1/me/producer/label/training/next', { method: 'POST', headers: auth() });

/** « Mis à jour aujourd'hui à 08:00 » / « hier à … » / date courte. */
export function updatedLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const day = (x: Date) => x.toISOString().slice(0, 10);
  if (day(d) === day(now)) return `aujourd'hui à ${time}`;
  const y = new Date(now.getTime() - 86_400_000);
  if (day(d) === day(y)) return `hier à ${time}`;
  return `le ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${time}`;
}
