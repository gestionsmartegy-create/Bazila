import { and, desc, eq, gte, lt, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { counterSales, kioskStock, stockMovements } from '../db/schema.js';
import type { CounterSale, KioskRepo, SaleItem, StockLine, StockMovement } from './repo.js';

const toSale = (r: typeof counterSales.$inferSelect): CounterSale => ({
  ...r,
  items: JSON.parse(r.items) as SaleItem[],
  method: r.method as CounterSale['method'],
});
const toMove = (r: typeof stockMovements.$inferSelect): StockMovement => ({
  ...r,
  reason: r.reason as StockMovement['reason'],
});

export class DrizzleKioskRepo implements KioskRepo {
  constructor(private readonly db: Db) {}
  async listStock(kioskId: string): Promise<StockLine[]> {
    return this.db
      .select()
      .from(kioskStock)
      .where(eq(kioskStock.kioskId, kioskId))
      .orderBy(kioskStock.productName);
  }
  async upsertStock(
    kioskId: string,
    line: {
      key: string;
      productName: string;
      category: StockLine['category'];
      deltaKg: number;
      capacityKg?: number;
      lastPricePerKg?: number | null;
    },
  ) {
    const [row] = await this.db
      .insert(kioskStock)
      .values({
        kioskId,
        key: line.key,
        productName: line.productName,
        category: line.category,
        stockKg: Math.max(0, line.deltaKg),
        capacityKg: line.capacityKg ?? 200,
        lastPricePerKg: line.lastPricePerKg ?? null,
      })
      .onConflictDoUpdate({
        target: [kioskStock.kioskId, kioskStock.key],
        set: {
          stockKg: sql`greatest(0, ${kioskStock.stockKg} + ${line.deltaKg})`,
          ...(line.capacityKg !== undefined ? { capacityKg: line.capacityKg } : {}),
          ...(line.lastPricePerKg !== undefined ? { lastPricePerKg: line.lastPricePerKg } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();
    return row!;
  }
  async setCapacity(kioskId: string, key: string, capacityKg: number) {
    const [row] = await this.db
      .update(kioskStock)
      .set({ capacityKg, updatedAt: new Date() })
      .where(and(eq(kioskStock.kioskId, kioskId), eq(kioskStock.key, key)))
      .returning();
    return row ?? null;
  }
  async addMovement(m: Omit<StockMovement, 'id' | 'createdAt'>) {
    const [row] = await this.db.insert(stockMovements).values(m).returning();
    return toMove(row!);
  }
  async listMovements(kioskId: string, from: Date, to: Date) {
    return (
      await this.db
        .select()
        .from(stockMovements)
        .where(
          and(
            eq(stockMovements.kioskId, kioskId),
            gte(stockMovements.createdAt, from),
            lt(stockMovements.createdAt, to),
          ),
        )
    ).map(toMove);
  }
  async createSale(s: Omit<CounterSale, 'id' | 'createdAt'>) {
    const [row] = await this.db
      .insert(counterSales)
      .values({ ...s, items: JSON.stringify(s.items) })
      .returning();
    return toSale(row!);
  }
  async listSales(kioskId: string, from: Date, to: Date) {
    return (
      await this.db
        .select()
        .from(counterSales)
        .where(
          and(
            eq(counterSales.kioskId, kioskId),
            gte(counterSales.createdAt, from),
            lt(counterSales.createdAt, to),
          ),
        )
        .orderBy(desc(counterSales.createdAt))
    ).map(toSale);
  }
}
