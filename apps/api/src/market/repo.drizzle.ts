import { and, desc, eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { labelProgress, priceAlerts } from '../db/schema.js';
import type { LabelProgress, MarketRepo, PriceAlert } from './repo.js';

export class DrizzleMarketRepo implements MarketRepo {
  constructor(private readonly db: Db) {}
  async listAlerts(userId: string): Promise<PriceAlert[]> {
    return this.db
      .select()
      .from(priceAlerts)
      .where(eq(priceAlerts.userId, userId))
      .orderBy(desc(priceAlerts.createdAt));
  }
  async createAlert(a: Omit<PriceAlert, 'id' | 'createdAt' | 'lastNotifiedAt' | 'active'>) {
    const [row] = await this.db.insert(priceAlerts).values(a).returning();
    return row!;
  }
  async updateAlert(
    id: string,
    userId: string,
    patch: Partial<Pick<PriceAlert, 'active' | 'thresholdPricePerKg' | 'lastNotifiedAt'>>,
  ) {
    const [row] = await this.db
      .update(priceAlerts)
      .set(patch)
      .where(and(eq(priceAlerts.id, id), eq(priceAlerts.userId, userId)))
      .returning();
    return row ?? null;
  }
  async deleteAlert(id: string, userId: string) {
    const rows = await this.db
      .delete(priceAlerts)
      .where(and(eq(priceAlerts.id, id), eq(priceAlerts.userId, userId)))
      .returning({ id: priceAlerts.id });
    return rows.length > 0;
  }
  async getLabel(userId: string): Promise<LabelProgress> {
    const [row] = await this.db
      .select()
      .from(labelProgress)
      .where(eq(labelProgress.userId, userId))
      .limit(1);
    return row
      ? { userId, trainingModule: row.trainingModule, inspectionDone: row.inspectionDone }
      : { userId, trainingModule: 0, inspectionDone: false };
  }
  async setLabel(userId: string, patch: Partial<Omit<LabelProgress, 'userId'>>) {
    const [row] = await this.db
      .insert(labelProgress)
      .values({ userId, ...patch })
      .onConflictDoUpdate({
        target: labelProgress.userId,
        set: { ...patch, updatedAt: new Date() },
      })
      .returning();
    return { userId, trainingModule: row!.trainingModule, inspectionDone: row!.inspectionDone };
  }
}
