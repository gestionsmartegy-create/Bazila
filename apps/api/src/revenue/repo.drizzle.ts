import { desc, eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { withdrawals } from '../db/schema.js';
import type { WithdrawalRecord, WithdrawalStatus, WithdrawalsRepo } from './repo.js';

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
  async create(w: Omit<WithdrawalRecord, 'id' | 'createdAt' | 'settledAt'>) {
    const [row] = await this.db.insert(withdrawals).values(w).returning();
    return toRec(row!);
  }
  async settle(id: string, status: WithdrawalStatus, providerRef: string | null) {
    const [row] = await this.db
      .update(withdrawals)
      .set({ status, providerRef, settledAt: new Date() })
      .where(eq(withdrawals.id, id))
      .returning();
    return row ? toRec(row) : null;
  }
}
