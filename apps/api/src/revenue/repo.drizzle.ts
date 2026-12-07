import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { withdrawals } from '../db/schema.js';
import type {
  NewWithdrawal,
  WithdrawalPatch,
  WithdrawalRecord,
  WithdrawalStatus,
  WithdrawalsRepo,
} from './repo.js';

const toRec = (r: typeof withdrawals.$inferSelect): WithdrawalRecord => ({
  ...r,
  status: r.status as WithdrawalStatus,
});

export class DrizzleWithdrawalsRepo implements WithdrawalsRepo {
  constructor(private readonly db: Db) {}
  async list(userId: string) {
    return (
      await this.db
        .select()
        .from(withdrawals)
        .where(eq(withdrawals.userId, userId))
        .orderBy(desc(withdrawals.createdAt))
    ).map(toRec);
  }
  async listAll(opts?: { unlimited?: boolean }) {
    const q = this.db.select().from(withdrawals).orderBy(desc(withdrawals.createdAt));
    return (await (opts?.unlimited ? q : q.limit(1000))).map(toRec);
  }
  async findById(id: string) {
    const [r] = await this.db.select().from(withdrawals).where(eq(withdrawals.id, id)).limit(1);
    return r ? toRec(r) : null;
  }
  async create(w: NewWithdrawal) {
    const [agg] = await this.db
      .select({ n: sql<number>`coalesce(max(${withdrawals.number}), 0)::int + 1` })
      .from(withdrawals);
    const [row] = await this.db
      .insert(withdrawals)
      .values({ ...w, number: agg?.n ?? 1 })
      .returning();
    return toRec(row!);
  }
  async update(id: string, patch: WithdrawalPatch) {
    const [row] = await this.db
      .update(withdrawals)
      .set(patch)
      .where(eq(withdrawals.id, id))
      .returning();
    return row ? toRec(row) : null;
  }
  async transition(id: string, from: readonly WithdrawalStatus[], patch: WithdrawalPatch) {
    const [row] = await this.db
      .update(withdrawals)
      .set(patch)
      .where(and(eq(withdrawals.id, id), inArray(withdrawals.status, [...from])))
      .returning();
    return row ? toRec(row) : null;
  }
  async settle(id: string, status: WithdrawalStatus, providerRef: string | null) {
    return this.update(id, { status, providerRef, settledAt: new Date() });
  }
}
