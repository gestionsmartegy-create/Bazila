import { desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { disputes } from '../db/schema.js';
import type {
  DisputeRecord,
  DisputeResolution,
  DisputeStatus,
  DisputeType,
  DisputesRepo,
} from './repo.js';

const toRec = (r: typeof disputes.$inferSelect): DisputeRecord => ({
  ...r,
  type: r.type as DisputeType,
  status: r.status as DisputeStatus,
  resolution: r.resolution as DisputeResolution | null,
});

export class DrizzleDisputesRepo implements DisputesRepo {
  constructor(private readonly db: Db) {}
  async create(
    d: Omit<
      DisputeRecord,
      | 'id'
      | 'number'
      | 'createdAt'
      | 'resolvedAt'
      | 'status'
      | 'resolution'
      | 'refundFcfa'
      | 'adminNote'
      | 'assignedTo'
      | 'firstResponseAt'
    >,
  ) {
    const [agg] = await this.db
      .select({ n: sql<number>`coalesce(max(${disputes.number}), 0)::int + 1` })
      .from(disputes);
    const [row] = await this.db
      .insert(disputes)
      .values({ ...d, number: agg?.n ?? 1 })
      .returning();
    return toRec(row!);
  }
  async findById(id: string) {
    const [r] = await this.db.select().from(disputes).where(eq(disputes.id, id)).limit(1);
    return r ? toRec(r) : null;
  }
  async findByOrder(orderId: string) {
    const [r] = await this.db
      .select()
      .from(disputes)
      .where(eq(disputes.orderId, orderId))
      .orderBy(desc(disputes.createdAt))
      .limit(1);
    return r ? toRec(r) : null;
  }
  async list(status?: DisputeStatus) {
    const rows = await this.db
      .select()
      .from(disputes)
      .where(status ? eq(disputes.status, status) : undefined)
      .orderBy(desc(disputes.createdAt))
      .limit(200);
    return rows.map(toRec);
  }
  async listForProducer(producerId: string) {
    return (await this.db.select().from(disputes).where(eq(disputes.producerId, producerId))).map(
      toRec,
    );
  }
  async update(
    id: string,
    patch: Partial<
      Pick<
        DisputeRecord,
        | 'status'
        | 'resolution'
        | 'refundFcfa'
        | 'adminNote'
        | 'resolvedAt'
        | 'assignedTo'
        | 'firstResponseAt'
      >
    >,
  ) {
    const [r] = await this.db.update(disputes).set(patch).where(eq(disputes.id, id)).returning();
    return r ? toRec(r) : null;
  }
}
