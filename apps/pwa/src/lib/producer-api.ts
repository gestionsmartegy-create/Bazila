import type { ProductCategory } from '@bazila/shared';
import { api } from './api.js';
import type { Promo } from './promo.js';
import { getAccessToken } from './session.js';

const auth = () => ({ Authorization: `Bearer ${getAccessToken() ?? ''}` });
const base = () =>
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '/api';

export interface MyProduct {
  id: string;
  name: string;
  category: ProductCategory;
  description: string | null;
  pricePerKg: number;
  quantityKg: number;
  minOrderKg: number;
  deliveryAvailable: boolean;
  pickupAvailable: boolean;
  status: 'draft' | 'active' | 'paused' | 'archived';
  photoUrls: string[];
  completeness: number;
  missing: ('photo' | 'quantity' | 'price')[];
  ratingAvg: number | null;
  ratingCount: number;
  offersCount: number;
  /** Date de récolte du lot en vente (AAAA-MM-JJ…), ou null. */
  harvestedAt: string | null;
  /** Promotion en cours ; `pricePerKg` reste le prix catalogue. */
  promo: Promo | null;
  createdAt: string;
}
export interface Dashboard {
  balanceFcfa: number;
  pendingFcfa: number;
  monthChangePct: number | null;
  counts: { active: number; offers: number; sold: number; drafts: number };
  recent: MyProduct[];
  isEmpty: boolean;
}
export interface MarketSuggestion {
  productName: string;
  pricePerKg: number;
  trendPct: number;
  source: string;
  updatedAt: string;
}
export interface Summary {
  product: MyProduct;
  gross: number;
  commissionPercent: number;
  commission: number;
  net: number;
}

const P = '/v1/me/producer';
export const getDashboard = () => api<Dashboard>(`${P}/dashboard`, { headers: auth() });
export const getMyProducts = () =>
  api<{ active: MyProduct[]; drafts: MyProduct[]; archived: MyProduct[] }>(`${P}/products`, {
    headers: auth(),
  });
export const getMyProduct = (id: string) =>
  api<MyProduct>(`${P}/products/${id}`, { headers: auth() });
export const createDraft = (body: { name: string; category: ProductCategory }) =>
  api<MyProduct>(`${P}/products`, { json: body, headers: auth() });
export const patchProduct = (
  id: string,
  body: Partial<
    Pick<
      MyProduct,
      | 'name'
      | 'category'
      | 'description'
      | 'pricePerKg'
      | 'quantityKg'
      | 'minOrderKg'
      | 'deliveryAvailable'
      | 'pickupAvailable'
      | 'harvestedAt'
    >
  >,
) => api<MyProduct>(`${P}/products/${id}`, { method: 'PATCH', json: body, headers: auth() });
export async function uploadProductPhoto(id: string, blob: Blob): Promise<MyProduct> {
  const fd = new FormData();
  fd.append('file', blob, 'photo.jpg');
  const res = await fetch(`${base()}${P}/products/${id}/photos`, {
    method: 'POST',
    body: fd,
    headers: auth(),
  });
  if (!res.ok) throw new Error(`photo ${res.status}`);
  return (await res.json()) as MyProduct;
}
export const deleteProductPhoto = (id: string, index: number) =>
  api<MyProduct>(`${P}/products/${id}/photos/${index}`, { method: 'DELETE', headers: auth() });
export const suggestPrice = (name: string) =>
  api<MarketSuggestion | null>(`${P}/market/suggest?name=${encodeURIComponent(name)}`, {
    headers: auth(),
  });
export const getSummary = (id: string) =>
  api<Summary>(`${P}/products/${id}/summary`, { headers: auth() });
export const publishProduct = (id: string) =>
  api<MyProduct>(`${P}/products/${id}/publish`, { method: 'POST', headers: auth() });
export const pauseProduct = (id: string) =>
  api<MyProduct>(`${P}/products/${id}/pause`, { method: 'POST', headers: auth() });
export const archiveProduct = (id: string) =>
  api<MyProduct>(`${P}/products/${id}/archive`, { method: 'POST', headers: auth() });
export const republishProduct = (id: string) =>
  api<MyProduct>(`${P}/products/${id}/republish`, { method: 'POST', headers: auth() });
export const photoSrc = (url: string) => `${base()}${url}`;
export const startPromotion = (
  id: string,
  body: { pricePerKg: number; days: number; note?: string },
) => api<MyProduct>(`${P}/products/${id}/promotion`, { json: body, headers: auth() });
export const stopPromotion = (id: string) =>
  api<MyProduct>(`${P}/products/${id}/promotion`, { method: 'DELETE', headers: auth() });
