import { count, desc, eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import {
  adminAuditLog,
  kiosks,
  marketPriceHistory,
  marketPrices,
  platformSettings,
} from '../db/schema.js';
import type { MarketPrice } from '../producer/repo.js';
import type { AdminRepo, AuditEntry, MarketPriceInput } from './repo.js';

export class DrizzleAdminRepo implements AdminRepo {
  constructor(private readonly db: Db) {}
  async log(e: Omit<AuditEntry, 'id' | 'createdAt'>) {
    const [row] = await this.db.insert(adminAuditLog).values(e).returning();
    return row!;
  }
  async listAudit(targetUserId: string) {
    return this.db
      .select()
      .from(adminAuditLog)
      .where(eq(adminAuditLog.targetUserId, targetUserId))
      .orderBy(desc(adminAuditLog.createdAt))
      .limit(50);
  }
  async getSettings() {
    const rows = await this.db.select().from(platformSettings);
    return Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value) as unknown]));
  }
  async setSettings(values: Record<string, unknown>, adminId: string) {
    for (const [key, v] of Object.entries(values)) {
      const value = JSON.stringify(v);
      await this.db
        .insert(platformSettings)
        .values({ key, value, updatedBy: adminId })
        .onConflictDoUpdate({
          target: platformSettings.key,
          set: { value, updatedBy: adminId, updatedAt: new Date() },
        });
    }
  }
  async upsertMarketPrice(p: MarketPriceInput, adminId: string): Promise<MarketPrice> {
    const [prev] = await this.db
      .select()
      .from(marketPrices)
      .where(eq(marketPrices.searchName, p.searchName))
      .limit(1);
    const trendPct =
      prev && prev.pricePerKg > 0
        ? Math.round(((p.pricePerKg - prev.pricePerKg) / prev.pricePerKg) * 100)
        : 0;
    const values = { ...p, trendPct, updatedAt: new Date() };
    const [row] = await this.db
      .insert(marketPrices)
      .values(values)
      .onConflictDoUpdate({ target: marketPrices.searchName, set: values })
      .returning();
    await this.db.insert(marketPriceHistory).values({
      searchName: p.searchName,
      pricePerKg: p.pricePerKg,
      source: p.source,
      recordedBy: adminId,
    });
    const r = row!;
    return {
      productName: r.productName,
      searchName: r.searchName,
      category: r.category,
      pricePerKg: r.pricePerKg,
      trendPct: r.trendPct,
      source: r.source,
      updatedAt: r.updatedAt,
    };
  }
  async countKiosks() {
    const [row] = await this.db.select({ n: count() }).from(kiosks);
    return Number(row?.n ?? 0);
  }
}
