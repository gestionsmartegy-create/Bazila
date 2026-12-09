import type { ProductCategory, Region } from '@bazila/shared';
import { api } from './api.js';
import type { Promo } from './promo.js';
import { getAccessToken } from './session.js';

const auth = () => (getAccessToken() ? { Authorization: `Bearer ${getAccessToken()}` } : {});

export interface ProductCard {
  id: string;
  name: string;
  category: ProductCategory;
  /** Prix payé : prix bradé pendant une promotion. */
  pricePerKg: number;
  /** Promotion en cours (`regularPricePerKg` = ancien prix), ou null. */
  promo?: Promo | null;
  harvestedAt?: string | null;
  quantityKg: number;
  available: boolean;
  region: Region | null;
  commune: string | null;
  certified: boolean;
  photoUrl: string | null;
  ratingAvg: number | null;
  ratingCount: number;
  producerName: string;
  isFavorite?: boolean;
}
export interface ProductDetail extends ProductCard {
  description: string | null;
  minOrderKg: number;
  deliveryAvailable: boolean;
  pickupAvailable: boolean;
  deliveryDelay: string;
  photoUrls: string[];
  producer: {
    id: string;
    name: string;
    initial: string;
    verified: boolean;
    certified: boolean;
    yearsOnBazila: number;
    memberSince: string;
    avatarUrl: string | null;
    /** L'utilisateur connecté a bloqué ce producteur. */
    blockedByMe?: boolean;
  };
}

export interface CatalogFilters {
  q?: string | undefined;
  categories?: ProductCategory[] | undefined;
  priceMin?: number | undefined;
  priceMax?: number | undefined;
  minQtyKg?: number | undefined;
  regions?: Region[] | undefined;
  certifiedOnly?: boolean | undefined;
  delivery?: boolean | undefined;
  pickup?: boolean | undefined;
  availableNow?: boolean | undefined;
}

export function toQuery(f: CatalogFilters, extra: Record<string, string | number> = {}): string {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.categories?.length) p.set('categories', f.categories.join(','));
  if (f.priceMin !== undefined) p.set('priceMin', String(f.priceMin));
  if (f.priceMax !== undefined) p.set('priceMax', String(f.priceMax));
  if (f.minQtyKg !== undefined) p.set('minQtyKg', String(f.minQtyKg));
  if (f.regions?.length) p.set('regions', f.regions.join(','));
  for (const k of ['certifiedOnly', 'delivery', 'pickup', 'availableNow'] as const)
    if (f[k]) p.set(k, 'true');
  for (const [k, v] of Object.entries(extra)) p.set(k, String(v));
  return p.toString();
}

export const searchProducts = (f: CatalogFilters, offset = 0, limit = 20) =>
  api<{ items: ProductCard[]; total: number; nextOffset: number | null }>(
    `/v1/catalog/products?${toQuery(f, { offset, limit })}`,
    { headers: auth() },
  );
export const countProducts = (f: CatalogFilters) =>
  api<{ total: number }>(`/v1/catalog/products/count?${toQuery(f)}`);
/** Promotions en cours, mises en avant à l'ouverture de l'application. */
export const getPromotions = () =>
  api<{ items: ProductCard[] }>('/v1/catalog/promotions', { headers: auth() });
export const getCategories = () =>
  api<{ key: ProductCategory; count: number }[]>('/v1/catalog/categories');
export const getProduct = (id: string) =>
  api<ProductDetail>(`/v1/catalog/products/${id}`, { headers: auth() });
export const getFavorites = () =>
  api<{ items: ProductCard[] }>('/v1/catalog/favorites', { headers: auth() });
export const addFavorite = (id: string) =>
  api<null>(`/v1/catalog/favorites/${id}`, { method: 'PUT', headers: auth() });
export const removeFavorite = (id: string) =>
  api<null>(`/v1/catalog/favorites/${id}`, { method: 'DELETE', headers: auth() });

export const CATEGORY_EMOJI: Record<ProductCategory, string> = {
  legumes: '🥬',
  fruits: '🍊',
  cereales: '🌾',
  legumineuses: '🥜',
  tubercules: '🥔',
  epices: '🌶️',
};
export const PRODUCT_EMOJI: [RegExp, string][] = [
  [/tomate/i, '🍅'],
  [/oignon/i, '🧅'],
  [/mangue/i, '🥭'],
  [/piment/i, '🌶️'],
  [/mil|ma[iï]s/i, '🌽'],
  [/carotte/i, '🥕'],
  [/chou/i, '🥬'],
  [/pomme de terre|patate/i, '🥔'],
  [/orange|citron/i, '🍊'],
  [/arachide|ni[ée]b[ée]/i, '🥜'],
  [/aubergine/i, '🍆'],
  [/gombo/i, '🫛'],
];
export const emojiFor = (p: { name: string; category: ProductCategory }) =>
  PRODUCT_EMOJI.find(([re]) => re.test(p.name))?.[1] ?? CATEGORY_EMOJI[p.category];
export const REGION_LABEL: Record<string, string> = {
  dakar: 'Dakar',
  thies: 'Thiès',
  'saint-louis': 'Saint-Louis',
  louga: 'Louga',
  kaolack: 'Kaolack',
  fatick: 'Fatick',
  kaffrine: 'Kaffrine',
  diourbel: 'Diourbel',
  tambacounda: 'Tambacounda',
  kedougou: 'Kédougou',
  kolda: 'Kolda',
  sedhiou: 'Sédhiou',
  ziguinchor: 'Ziguinchor',
  matam: 'Matam',
};
