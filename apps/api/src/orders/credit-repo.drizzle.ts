import { and, desc, eq, max, sql, sum } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { commissionCreditEntries, commissionCreditTopups } from '../db/schema.js';
import type { PaymentStatus } from './repo.js';
import type {
  AddCreditResult,
  CommissionCreditRepo,
  CreditEntryKind,
  CreditEntryRecord,
  CreditTopupRecord,
  NewCreditEntry,
  NewCreditTopup,
} from './credit-repo.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const toEntry = (r: typeof commissionCreditEntries.$inferSelect): CreditEntryRecord => ({
  ...r,
  kind: r.kind as CreditEntryKind,
});

export class DrizzleCommissionCreditRepo implements CommissionCreditRepo {
  constructor(private readonly db: Db) {}
  async balance(producerId: string) {
    const [r] = await this.db
      .select({ total: sum(commissionCreditEntries.amountFcfa) })
      .from(commissionCreditEntries)
      .where(eq(commissionCreditEntries.producerId, producerId));
    return Number(r?.total ?? 0);
  }
  async listEntries(producerId: string, limit = 200) {
    return (
      await this.db
        .select()
        .from(commissionCreditEntries)
        .where(eq(commissionCreditEntries.producerId, producerId))
        .orderBy(desc(commissionCreditEntries.createdAt))
        .limit(limit)
    ).map(toEntry);
  }
  async balances() {
    const rows = await this.db
      .select({
        producerId: commissionCreditEntries.producerId,
        total: sum(commissionCreditEntries.amountFcfa),
        lastAt: max(commissionCreditEntries.createdAt),
      })
      .from(commissionCreditEntries)
      .groupBy(commissionCreditEntries.producerId)
      .orderBy(desc(max(commissionCreditEntries.createdAt)));
    return rows.map((r) => ({
      producerId: r.producerId,
      balanceFcfa: Number(r.total ?? 0),
      lastAt: r.lastAt ?? new Date(0),
    }));
  }
  async addEntry(e: NewCreditEntry, opts: { floor?: boolean } = {}): Promise<AddCreditResult> {
    return this.db.transaction(async (tx) => {
      // Un verrou par producteur : deux prélèvements simultanés ne peuvent pas passer sous zéro.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'credit:' + e.producerId}))`);
      const [r] = await tx
        .select({ total: sum(commissionCreditEntries.amountFcfa) })
        .from(commissionCreditEntries)
        .where(eq(commissionCreditEntries.producerId, e.producerId));
      const before = Number(r?.total ?? 0);
      if (opts.floor && before + e.amountFcfa < 0) return 'insufficient' as const;
      const [row] = await tx
        .insert(commissionCreditEntries)
        .values(e)
        .onConflictDoNothing({ target: commissionCreditEntries.dedupeKey })
        .returning();
      if (!row) return 'duplicate' as const;
      return { entry: toEntry(row), balanceFcfa: before + e.amountFcfa };
    });
  }
  async createTopup(t: NewCreditTopup) {
    const [r] = await this.db.insert(commissionCreditTopups).values(t).returning();
    return r!;
  }
  async findTopup(id: string) {
    // Les identifiants des encaisseurs arrivent tels quels : pas de requête sur un id non UUID.
    if (!UUID.test(id)) return null;
    const [r] = await this.db
      .select()
      .from(commissionCreditTopups)
      .where(eq(commissionCreditTopups.id, id))
      .limit(1);
    return r ?? null;
  }
  async findTopupByRef(providerRef: string) {
    const [r] = await this.db
      .select()
      .from(commissionCreditTopups)
      .where(eq(commissionCreditTopups.providerRef, providerRef))
      .limit(1);
    return r ?? null;
  }
  async listTopups(producerId: string) {
    return this.db
      .select()
      .from(commissionCreditTopups)
      .where(eq(commissionCreditTopups.producerId, producerId))
      .orderBy(desc(commissionCreditTopups.createdAt))
      .limit(200);
  }
  async updateTopup(
    id: string,
    patch: Partial<Pick<CreditTopupRecord, 'providerRef' | 'launchUrl'>>,
  ) {
    const [r] = await this.db
      .update(commissionCreditTopups)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(commissionCreditTopups.id, id))
      .returning();
    return r ?? null;
  }
  async settleTopup(id: string, status: Exclude<PaymentStatus, 'pending'>) {
    const [r] = await this.db
      .update(commissionCreditTopups)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(commissionCreditTopups.id, id), eq(commissionCreditTopups.status, 'pending')))
      .returning();
    return r ?? null;
  }
}
