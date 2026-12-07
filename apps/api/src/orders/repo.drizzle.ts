import type { OrderStatus } from '@bazila/shared';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { orderEvents, orderItems, orders, payments } from '../db/schema.js';
import type {
  NewOrder,
  NewOrderItem,
  OrderEventRecord,
  OrderItemRecord,
  OrderPatch,
  OrderRecord,
  OrdersRepo,
  PaymentRecord,
} from './repo.js';

const toOrder = (r: typeof orders.$inferSelect): OrderRecord => ({ ...r });
const toItem = (r: typeof orderItems.$inferSelect): OrderItemRecord => ({ ...r });
const toEvent = (r: typeof orderEvents.$inferSelect): OrderEventRecord => ({ ...r });
const toPayment = (r: typeof payments.$inferSelect): PaymentRecord => ({ ...r });

export class DrizzleOrdersRepo implements OrdersRepo {
  constructor(private readonly db: Db) {}
  async create(o: NewOrder, items: NewOrderItem[]) {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.insert(orders).values(o).returning();
      if (items.length)
        await tx
          .insert(orderItems)
          .values(items.map((it) => ({ ...it, orderId: row!.id, status: o.status })));
      return toOrder(row!);
    });
  }
  async findById(id: string) {
    const [r] = await this.db.select().from(orders).where(eq(orders.id, id)).limit(1);
    return r ? toOrder(r) : null;
  }
  async findByReference(reference: string) {
    const [r] = await this.db.select().from(orders).where(eq(orders.reference, reference)).limit(1);
    return r ? toOrder(r) : null;
  }
  async listForBuyer(buyerId: string) {
    return (
      await this.db
        .select()
        .from(orders)
        .where(eq(orders.buyerId, buyerId))
        .orderBy(desc(orders.createdAt))
    ).map(toOrder);
  }
  async listForProducer(producerId: string) {
    const ids = (
      await this.db
        .selectDistinct({ id: orderItems.orderId })
        .from(orderItems)
        .where(eq(orderItems.producerId, producerId))
    ).map((r) => r.id);
    if (!ids.length) return [];
    return (
      await this.db
        .select()
        .from(orders)
        .where(inArray(orders.id, ids))
        .orderBy(desc(orders.createdAt))
    ).map(toOrder);
  }
  async listForKiosk(kioskId: string) {
    return (
      await this.db
        .select()
        .from(orders)
        .where(eq(orders.kioskId, kioskId))
        .orderBy(desc(orders.createdAt))
    ).map(toOrder);
  }
  async listAll(opts?: { unlimited?: boolean }) {
    const q = this.db.select().from(orders).orderBy(desc(orders.createdAt));
    return (await (opts?.unlimited ? q : q.limit(500))).map(toOrder);
  }
  async listEverything() {
    const [o, i, p] = await Promise.all([
      this.db.select().from(orders).orderBy(desc(orders.createdAt)),
      this.db.select().from(orderItems),
      this.db.select().from(payments).orderBy(asc(payments.createdAt)),
    ]);
    return { orders: o.map(toOrder), items: i.map(toItem), payments: p.map(toPayment) };
  }
  async update(id: string, patch: OrderPatch) {
    const [r] = await this.db
      .update(orders)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(orders.id, id))
      .returning();
    return r ? toOrder(r) : null;
  }
  async listItems(orderId: string) {
    return (await this.db.select().from(orderItems).where(eq(orderItems.orderId, orderId))).map(
      toItem,
    );
  }
  async listItemsForProducer(producerId: string) {
    return (
      await this.db.select().from(orderItems).where(eq(orderItems.producerId, producerId))
    ).map(toItem);
  }
  async listItemsForOrders(orderIds: string[]) {
    if (!orderIds.length) return [];
    return (
      await this.db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds))
    ).map(toItem);
  }
  async setItemsStatus(
    orderId: string,
    status: OrderStatus,
    opts: { producerId?: string; onlyIds?: string[]; fulfilledAt?: Date } = {},
  ) {
    if (opts.onlyIds && !opts.onlyIds.length) return;
    await this.db
      .update(orderItems)
      .set({
        status,
        ...(opts.fulfilledAt
          ? {
              fulfilledAt: sql`coalesce(${orderItems.fulfilledAt}, ${opts.fulfilledAt.toISOString()}::timestamptz)`,
            }
          : {}),
      })
      .where(
        and(
          eq(orderItems.orderId, orderId),
          opts.producerId ? eq(orderItems.producerId, opts.producerId) : undefined,
          opts.onlyIds ? inArray(orderItems.id, opts.onlyIds) : undefined,
        ),
      );
  }
  async addEvent(e: Omit<OrderEventRecord, 'id' | 'createdAt'>) {
    const [r] = await this.db.insert(orderEvents).values(e).returning();
    return toEvent(r!);
  }
  async listEvents(orderId: string) {
    return (
      await this.db
        .select()
        .from(orderEvents)
        .where(eq(orderEvents.orderId, orderId))
        .orderBy(asc(orderEvents.createdAt))
    ).map(toEvent);
  }
  async createPayment(p: Omit<PaymentRecord, 'id' | 'createdAt' | 'updatedAt'>) {
    const [r] = await this.db.insert(payments).values(p).returning();
    return toPayment(r!);
  }
  async findPayment(id: string) {
    const [r] = await this.db.select().from(payments).where(eq(payments.id, id)).limit(1);
    return r ? toPayment(r) : null;
  }
  async findPaymentByRef(providerRef: string) {
    const [r] = await this.db
      .select()
      .from(payments)
      .where(eq(payments.providerRef, providerRef))
      .limit(1);
    return r ? toPayment(r) : null;
  }
  async listPayments(orderId: string) {
    return (
      await this.db
        .select()
        .from(payments)
        .where(eq(payments.orderId, orderId))
        .orderBy(desc(payments.createdAt))
    ).map(toPayment);
  }
  async updatePayment(
    id: string,
    patch: Partial<Pick<PaymentRecord, 'status' | 'providerRef' | 'launchUrl'>>,
  ) {
    const [r] = await this.db
      .update(payments)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(payments.id, id))
      .returning();
    return r ? toPayment(r) : null;
  }
}
