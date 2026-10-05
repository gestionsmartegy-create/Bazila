import { and, desc, eq } from 'drizzle-orm';
import type { CatalogRepo } from '../catalog/repo.js';
import { normalize, type ProductRecord } from '../catalog/repo.js';
import type { Db } from '../db/client.js';
import { marketPrices, products } from '../db/schema.js';
import type { MarketPrice, ProducerRepo, ProductDraftInput, ProductPatch } from './repo.js';

export class DrizzleProducerRepo implements ProducerRepo {
  constructor(
    private readonly db: Db,
    private readonly catalog: CatalogRepo,
  ) {}
  async listByProducer(producerId: string) {
    const rows = await this.db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.producerId, producerId))
      .orderBy(desc(products.updatedAt));
    const out: ProductRecord[] = [];
    for (const r of rows) {
      const p = await this.catalog.findById(r.id);
      if (p) out.push(p);
    }
    return out;
  }
  async findOwned(id: string, producerId: string) {
    const p = await this.catalog.findById(id);
    return p && p.producerId === producerId ? p : null;
  }
  async createDraft(producerId: string, input: ProductDraftInput) {
    const [row] = await this.db
      .insert(products)
      .values({
        producerId,
        name: input.name,
        searchName: normalize(input.name),
        category: input.category,
        pricePerKg: 0,
        quantityKg: 0,
        status: 'draft',
      })
      .returning({ id: products.id });
    return (await this.catalog.findById(row!.id))!;
  }
  async update(id: string, producerId: string, patch: ProductPatch) {
    const { photoKeys, name, ratingAvgX10, ...rest } = patch;
    await this.db
      .update(products)
      .set({
        ...rest,
        ...(ratingAvgX10 !== undefined ? { ratingAvg: ratingAvgX10 } : {}),
        ...(name !== undefined ? { name, searchName: normalize(name) } : {}),
        ...(photoKeys !== undefined ? { photoKeys: JSON.stringify(photoKeys) } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(products.id, id), eq(products.producerId, producerId)));
    return this.findOwned(id, producerId);
  }
  async listMarketPrices(): Promise<MarketPrice[]> {
    const rows = await this.db.select().from(marketPrices).orderBy(marketPrices.productName);
    return rows.map((r) => ({
      productName: r.productName,
      searchName: r.searchName,
      category: r.category,
      pricePerKg: r.pricePerKg,
      trendPct: r.trendPct,
      source: r.source,
      updatedAt: r.updatedAt,
    }));
  }
}
