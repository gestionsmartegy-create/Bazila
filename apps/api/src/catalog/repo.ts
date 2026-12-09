import type { ProductCategory, Region } from '@bazila/shared';

export interface ProducerSummary {
  id: string;
  firstName: string | null;
  lastName: string | null;
  region: Region | null;
  commune: string | null;
  isCertified: boolean;
  isVerified: boolean; // KYC approuvé
  memberSince: Date;
  avatarKey: string | null;
}

export interface ProductRecord {
  id: string;
  producerId: string;
  name: string;
  searchName: string;
  category: ProductCategory;
  description: string | null;
  pricePerKg: number;
  quantityKg: number;
  minOrderKg: number;
  deliveryAvailable: boolean;
  pickupAvailable: boolean;
  deliveryDelay: string;
  photoKeys: string[];
  status: 'draft' | 'active' | 'paused' | 'archived';
  ratingAvgX10: number | null;
  ratingCount: number;
  /** Récolte du lot en vente. */
  harvestedAt?: Date | null;
  /** Promotion du producteur (invendu bradé). */
  promoPricePerKg?: number | null;
  promoUntil?: Date | null;
  promoNote?: string | null;
  createdAt: Date;
  producer: ProducerSummary;
}

export interface CatalogFilters {
  q?: string;
  categories?: ProductCategory[];
  priceMin?: number;
  priceMax?: number;
  /** Quantité minimale disponible souhaitée (kg). */
  minQtyKg?: number;
  regions?: Region[];
  certifiedOnly?: boolean;
  delivery?: boolean;
  pickup?: boolean;
  availableNow?: boolean;
  /** Producteurs bloqués par l'utilisateur connecté. */
  excludeProducerIds?: string[];
  limit: number;
  offset: number;
}

export interface CatalogPage {
  items: ProductRecord[];
  total: number;
}

export interface FavoriteRecord {
  userId: string;
  productId: string;
  notifyRestock: boolean;
  createdAt: Date;
}

export interface CatalogRepo {
  search(f: CatalogFilters): Promise<CatalogPage>;
  findById(id: string): Promise<ProductRecord | null>;
  categoryCounts(): Promise<Record<string, number>>;
  listFavorites(userId: string): Promise<ProductRecord[]>;
  favoriteIds(userId: string): Promise<Set<string>>;
  addFavorite(userId: string, productId: string): Promise<void>;
  removeFavorite(userId: string, productId: string): Promise<void>;
  /** Volume actif publié par produit (premier mot du nom normalisé) et région dominante (US-FRA-005). */
  volumeByProduct(): Promise<ProductVolume[]>;
  /** Produits actifs avec une promotion en cours, la plus forte remise d'abord. */
  listPromotions(): Promise<ProductRecord[]>;
}

export interface ProductVolume {
  key: string;
  productName: string;
  region: string | null;
  totalKg: number;
}

export function aggregateVolumes(products: ProductRecord[]): ProductVolume[] {
  const map = new Map<string, { name: string; total: number; regions: Map<string, number> }>();
  for (const p of products) {
    if (p.status !== 'active' || p.quantityKg <= 0) continue;
    const key = p.searchName.split(' ')[0] ?? p.searchName;
    const e = map.get(key) ?? {
      name: p.name.split(' ')[0] ?? p.name,
      total: 0,
      regions: new Map(),
    };
    e.total += p.quantityKg;
    const r = p.producer.commune ?? p.producer.region ?? '—';
    e.regions.set(r, (e.regions.get(r) ?? 0) + p.quantityKg);
    map.set(key, e);
  }
  return [...map.entries()]
    .map(([key, e]) => ({
      key,
      productName: e.name,
      region: [...e.regions.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
      totalKg: e.total,
    }))
    .sort((a, b) => b.totalKg - a.totalKg);
}

/** « Tomates fraîches » → « tomates fraiches » : minuscules, sans accents, espaces normalisés. */
export const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Distance de Levenshtein bornée, pour la tolérance aux fautes simples en mémoire. */
function lev(a: string, b: string): number {
  const m = a.length,
    n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array<number>(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0]![j] = j;
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      d[i]![j] = Math.min(
        d[i - 1]![j]! + 1,
        d[i]![j - 1]! + 1,
        d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
  return d[m]![n]!;
}
export function matchesQuery(searchName: string, q: string): boolean {
  const nq = normalize(q);
  if (!nq) return true;
  if (searchName.includes(nq)) return true;
  // tolérance : chaque mot de la requête est à ≤ 1 faute d'un mot du nom (≥ 4 lettres)
  const words = searchName.split(' ');
  return nq
    .split(' ')
    .every(
      (w) =>
        w.length >= 4 && words.some((x) => Math.abs(x.length - w.length) <= 1 && lev(x, w) <= 1),
    );
}

export function applyFilters(all: ProductRecord[], f: CatalogFilters): CatalogPage {
  const items = all.filter((p) => {
    if (p.status !== 'active') return false;
    if (f.q && !matchesQuery(p.searchName, f.q)) return false;
    if (f.categories?.length && !f.categories.includes(p.category)) return false;
    if (f.priceMin !== undefined && p.pricePerKg < f.priceMin) return false;
    if (f.priceMax !== undefined && p.pricePerKg > f.priceMax) return false;
    if (f.minQtyKg !== undefined && p.quantityKg < f.minQtyKg) return false;
    if (f.regions?.length && (!p.producer.region || !f.regions.includes(p.producer.region)))
      return false;
    if (f.certifiedOnly && !p.producer.isCertified) return false;
    if (f.delivery && !p.deliveryAvailable) return false;
    if (f.pickup && !p.pickupAvailable) return false;
    if (f.availableNow && p.quantityKg <= 0) return false;
    if (f.excludeProducerIds?.includes(p.producer.id)) return false;
    return true;
  });
  items.sort(
    (a, b) =>
      Number(b.producer.isCertified) - Number(a.producer.isCertified) ||
      b.createdAt.getTime() - a.createdAt.getTime() ||
      a.id.localeCompare(b.id),
  );
  return { items: items.slice(f.offset, f.offset + f.limit), total: items.length };
}

export class MemoryCatalogRepo implements CatalogRepo {
  constructor(
    public products: ProductRecord[] = [],
    private favorites: FavoriteRecord[] = [],
  ) {}
  async volumeByProduct() {
    return aggregateVolumes(this.products);
  }
  async search(f: CatalogFilters) {
    return applyFilters(this.products, f);
  }
  async findById(id: string) {
    return this.products.find((p) => p.id === id) ?? null;
  }
  async listPromotions() {
    const now = new Date();
    return this.products.filter(
      (p) =>
        p.status === 'active' &&
        p.promoPricePerKg != null &&
        p.promoUntil != null &&
        p.promoUntil > now &&
        p.promoPricePerKg < p.pricePerKg,
    );
  }
  async categoryCounts() {
    const c: Record<string, number> = {};
    for (const p of this.products)
      if (p.status === 'active') c[p.category] = (c[p.category] ?? 0) + 1;
    return c;
  }
  async listFavorites(userId: string) {
    const ids = this.favorites.filter((f) => f.userId === userId).map((f) => f.productId);
    return this.products.filter((p) => ids.includes(p.id));
  }
  async favoriteIds(userId: string) {
    return new Set(this.favorites.filter((f) => f.userId === userId).map((f) => f.productId));
  }
  async addFavorite(userId: string, productId: string) {
    if (!this.favorites.some((f) => f.userId === userId && f.productId === productId))
      this.favorites.push({ userId, productId, notifyRestock: true, createdAt: new Date() });
  }
  async removeFavorite(userId: string, productId: string) {
    this.favorites = this.favorites.filter(
      (f) => !(f.userId === userId && f.productId === productId),
    );
  }
}
