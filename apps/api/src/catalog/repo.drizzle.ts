import type { ProductCategory, Region } from '@bazila/shared';
import { and, desc, eq, gt, gte, inArray, lte, notInArray, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { favorites, products, users } from '../db/schema.js';
import {
  aggregateVolumes,
  normalize,
  type CatalogFilters,
  type CatalogRepo,
  type ProductRecord,
} from './repo.js';

type Row = { p: typeof products.$inferSelect; u: typeof users.$inferSelect };

const toRecord = ({ p, u }: Row): ProductRecord => ({
  id: p.id,
  producerId: p.producerId,
  name: p.name,
  searchName: p.searchName,
  category: p.category,
  description: p.description,
  pricePerKg: p.pricePerKg,
  quantityKg: p.quantityKg,
  minOrderKg: p.minOrderKg,
  deliveryAvailable: p.deliveryAvailable,
  pickupAvailable: p.pickupAvailable,
  deliveryDelay: p.deliveryDelay,
  photoKeys: p.photoKeys ? (JSON.parse(p.photoKeys) as string[]) : [],
  status: p.status,
  ratingAvgX10: p.ratingAvg,
  ratingCount: p.ratingCount,
  harvestedAt: p.harvestedAt,
  promoPricePerKg: p.promoPricePerKg,
  promoUntil: p.promoUntil,
  promoNote: p.promoNote,
  createdAt: p.createdAt,
  producer: {
    id: u.id,
    firstName: u.firstName,
    lastName: u.lastName,
    region: u.region as Region | null,
    commune: u.commune,
    isCertified: u.isCertified,
    isVerified: u.kycStatus === 'approved',
    memberSince: u.createdAt,
    avatarKey: u.avatarKey,
  },
});

export class DrizzleCatalogRepo implements CatalogRepo {
  constructor(private readonly db: Db) {}

  private where(f: CatalogFilters): SQL {
    const conds: SQL[] = [eq(products.status, 'active')];
    if (f.q) {
      const nq = normalize(f.q);
      // sous-chaîne, ou similarité par mot (pg_trgm word_similarity) : « tomatos » → 0,63, mot sans rapport → < 0,2
      conds.push(
        sql`(${products.searchName} LIKE ${'%' + nq + '%'} OR word_similarity(${nq}, ${products.searchName}) > 0.5)`,
      );
    }
    if (f.categories?.length)
      conds.push(inArray(products.category, f.categories as ProductCategory[]));
    if (f.priceMin !== undefined) conds.push(gte(products.pricePerKg, f.priceMin));
    if (f.priceMax !== undefined) conds.push(lte(products.pricePerKg, f.priceMax));
    if (f.minQtyKg !== undefined) conds.push(gte(products.quantityKg, f.minQtyKg));
    if (f.regions?.length) conds.push(inArray(users.region, f.regions));
    if (f.certifiedOnly) conds.push(eq(users.isCertified, true));
    if (f.delivery) conds.push(eq(products.deliveryAvailable, true));
    if (f.pickup) conds.push(eq(products.pickupAvailable, true));
    if (f.availableNow) conds.push(sql`${products.quantityKg} > 0`);
    if (f.excludeProducerIds?.length)
      conds.push(notInArray(products.producerId, f.excludeProducerIds));
    return and(...conds)!;
  }

  async search(f: CatalogFilters) {
    const w = this.where(f);
    const rows = await this.db
      .select({ p: products, u: users })
      .from(products)
      .innerJoin(users, eq(users.id, products.producerId))
      .where(w)
      .orderBy(desc(users.isCertified), desc(products.createdAt), products.id)
      .limit(f.limit)
      .offset(f.offset);
    const [c] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(products)
      .innerJoin(users, eq(users.id, products.producerId))
      .where(w);
    return { items: rows.map(toRecord), total: c?.n ?? 0 };
  }
  async findById(id: string) {
    const [row] = await this.db
      .select({ p: products, u: users })
      .from(products)
      .innerJoin(users, eq(users.id, products.producerId))
      .where(eq(products.id, id))
      .limit(1);
    return row ? toRecord(row) : null;
  }
  async listPromotions() {
    const rows = await this.db
      .select({ p: products, u: users })
      .from(products)
      .innerJoin(users, eq(users.id, products.producerId))
      .where(
        and(
          eq(products.status, 'active'),
          gt(products.promoUntil, new Date()),
          sql`${products.promoPricePerKg} < ${products.pricePerKg}`,
        ),
      )
      .orderBy(sql`${products.promoPricePerKg}::float / nullif(${products.pricePerKg}, 0)`)
      .limit(100);
    return rows.map(toRecord);
  }
  async categoryCounts() {
    const rows = await this.db
      .select({ category: products.category, n: sql<number>`count(*)::int` })
      .from(products)
      .where(eq(products.status, 'active'))
      .groupBy(products.category);
    return Object.fromEntries(rows.map((r) => [r.category, r.n]));
  }
  async listFavorites(userId: string) {
    const rows = await this.db
      .select({ p: products, u: users })
      .from(favorites)
      .innerJoin(products, eq(products.id, favorites.productId))
      .innerJoin(users, eq(users.id, products.producerId))
      .where(eq(favorites.userId, userId))
      .orderBy(desc(favorites.createdAt));
    return rows.map(toRecord);
  }
  async favoriteIds(userId: string) {
    const rows = await this.db
      .select({ id: favorites.productId })
      .from(favorites)
      .where(eq(favorites.userId, userId));
    return new Set(rows.map((r) => r.id));
  }
  async addFavorite(userId: string, productId: string) {
    await this.db.insert(favorites).values({ userId, productId }).onConflictDoNothing();
  }
  async removeFavorite(userId: string, productId: string) {
    await this.db
      .delete(favorites)
      .where(and(eq(favorites.userId, userId), eq(favorites.productId, productId)));
  }
  async volumeByProduct() {
    const rows = await this.db
      .select({ p: products, u: users })
      .from(products)
      .innerJoin(users, eq(users.id, products.producerId))
      .where(eq(products.status, 'active'));
    return aggregateVolumes(rows.map(toRecord));
  }
}
