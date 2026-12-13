import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { cashCommissionPayments, cashCommissions } from '../db/schema.js';
import type {
  CashCommissionPatch,
  CashCommissionRecord,
  CashCommissionStatus,
  CashCommissionsRepo,
  CommissionPaymentRecord,
  NewCashCommission,
} from './commission-repo.js';

const toRec = (r: typeof cashCommissions.$inferSelect): CashCommissionRecord => ({
  ...r,
  status: r.status as CashCommissionStatus,
});
const toPay = (r: typeof cashCommissionPayments.$inferSelect): CommissionPaymentRecord => ({
  ...r,
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class DrizzleCashCommissionsRepo implements CashCommissionsRepo {
  constructor(private readonly db: Db) {}
  async create(c: NewCashCommission) {
    const [row] = await this.db.insert(cashCommissions).values(c).onConflictDoNothing().returning();
    return row ? toRec(row) : (await this.find(c.orderId, c.producerId))!;
  }
  async findById(id: string) {
    if (!UUID.test(id)) return null;
    const [r] = await this.db
      .select()
      .from(cashCommissions)
      .where(eq(cashCommissions.id, id))
      .limit(1);
    return r ? toRec(r) : null;
  }
  async find(orderId: string, producerId: string) {
    const [r] = await this.db
      .select()
      .from(cashCommissions)
      .where(and(eq(cashCommissions.orderId, orderId), eq(cashCommissions.producerId, producerId)))
      .limit(1);
    return r ? toRec(r) : null;
  }
  async listForOrder(orderId: string) {
    return (
      await this.db.select().from(cashCommissions).where(eq(cashCommissions.orderId, orderId))
    ).map(toRec);
  }
  async listForProducer(producerId: string) {
    return (
      await this.db
        .select()
        .from(cashCommissions)
        .where(eq(cashCommissions.producerId, producerId))
        .orderBy(desc(cashCommissions.createdAt))
    ).map(toRec);
  }
  async listAll(status?: readonly CashCommissionStatus[]) {
    return (
      await this.db
        .select()
        .from(cashCommissions)
        .where(status ? inArray(cashCommissions.status, [...status]) : undefined)
        .orderBy(desc(cashCommissions.createdAt))
        .limit(1000)
    ).map(toRec);
  }
  async transition(id: string, from: readonly CashCommissionStatus[], patch: CashCommissionPatch) {
    const [r] = await this.db
      .update(cashCommissions)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(cashCommissions.id, id), inArray(cashCommissions.status, [...from])))
      .returning();
    return r ? toRec(r) : null;
  }
  async update(id: string, patch: CashCommissionPatch) {
    const [r] = await this.db
      .update(cashCommissions)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(cashCommissions.id, id))
      .returning();
    return r ? toRec(r) : null;
  }
  async createPayment(p: Omit<CommissionPaymentRecord, 'id' | 'createdAt' | 'updatedAt'>) {
    const [r] = await this.db.insert(cashCommissionPayments).values(p).returning();
    return toPay(r!);
  }
  async findPayment(id: string) {
    // Les identifiants des encaisseurs arrivent tels quels : pas de requête sur un id non UUID.
    if (!UUID.test(id)) return null;
    const [r] = await this.db
      .select()
      .from(cashCommissionPayments)
      .where(eq(cashCommissionPayments.id, id))
      .limit(1);
    return r ? toPay(r) : null;
  }
  async findPaymentByRef(providerRef: string) {
    const [r] = await this.db
      .select()
      .from(cashCommissionPayments)
      .where(eq(cashCommissionPayments.providerRef, providerRef))
      .limit(1);
    return r ? toPay(r) : null;
  }
  async listPayments(commissionId: string) {
    return (
      await this.db
        .select()
        .from(cashCommissionPayments)
        .where(eq(cashCommissionPayments.commissionId, commissionId))
        .orderBy(desc(cashCommissionPayments.createdAt))
    ).map(toPay);
  }
  async updatePayment(
    id: string,
    patch: Partial<Pick<CommissionPaymentRecord, 'status' | 'providerRef' | 'launchUrl'>>,
  ) {
    const [r] = await this.db
      .update(cashCommissionPayments)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(cashCommissionPayments.id, id))
      .returning();
    return r ? toPay(r) : null;
  }
}
