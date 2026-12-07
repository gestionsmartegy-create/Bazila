import type { ProductCategory } from '@bazila/shared';
import type { ProductRecord } from '../catalog/repo.js';

export interface MarketPrice {
  productName: string;
  searchName: string;
  category: ProductCategory;
  pricePerKg: number;
  trendPct: number;
  source: string;
  updatedAt: Date;
}

export interface ProductDraftInput {
  name: string;
  category: ProductCategory;
}
export interface ProductPatch {
  name?: string;
  category?: ProductCategory;
  description?: string | null;
  pricePerKg?: number;
  quantityKg?: number;
  minOrderKg?: number;
  deliveryAvailable?: boolean;
  pickupAvailable?: boolean;
  photoKeys?: string[];
  status?: ProductRecord['status'];
  ratingAvgX10?: number | null;
  ratingCount?: number;
  harvestedAt?: Date | null;
  promoPricePerKg?: number | null;
  promoUntil?: Date | null;
  promoNote?: string | null;
}

export interface ProducerRepo {
  listByProducer(producerId: string): Promise<ProductRecord[]>;
  findOwned(id: string, producerId: string): Promise<ProductRecord | null>;
  createDraft(producerId: string, input: ProductDraftInput): Promise<ProductRecord>;
  update(id: string, producerId: string, patch: ProductPatch): Promise<ProductRecord | null>;
  listMarketPrices(): Promise<MarketPrice[]>;
}

/** Complétude d'un brouillon (US-PROD-003) : photo, quantité, prix, description. */
export function completeness(p: ProductRecord): number {
  let n = 0;
  if (p.photoKeys.length) n += 40;
  if (p.quantityKg > 0) n += 30;
  if (p.pricePerKg > 0) n += 30;
  return n;
}

/** Ce qui manque pour publier (US-PROD-006). */
export function missingForPublish(p: ProductRecord): string[] {
  const m: string[] = [];
  if (!p.photoKeys.length) m.push('photo');
  if (p.quantityKg <= 0) m.push('quantity');
  if (p.pricePerKg <= 0) m.push('price');
  return m;
}
