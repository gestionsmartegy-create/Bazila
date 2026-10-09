import { desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { accountRecoveries, supportTickets } from '../db/schema.js';
import type {
  NewTicket,
  Recovery,
  RecoveryStatus,
  SupportRepo,
  Ticket,
  TicketControl,
  TicketPatch,
  TicketPriority,
  TicketStatus,
} from './repo.js';

const toTicket = (r: typeof supportTickets.$inferSelect): Ticket => ({
  ...r,
  control: r.control as TicketControl,
  priority: r.priority as TicketPriority,
  status: r.status as TicketStatus,
});
const toRecovery = (r: typeof accountRecoveries.$inferSelect): Recovery => ({
  ...r,
  status: r.status as RecoveryStatus,
});

export class DrizzleSupportRepo implements SupportRepo {
  constructor(private readonly db: Db) {}
  async listTickets() {
    return (
      await this.db.select().from(supportTickets).orderBy(desc(supportTickets.createdAt)).limit(500)
    ).map(toTicket);
  }
  async findTicket(id: string) {
    const [r] = await this.db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.id, id))
      .limit(1);
    return r ? toTicket(r) : null;
  }
  async createTicket(t: NewTicket) {
    const [agg] = await this.db
      .select({ n: sql<number>`coalesce(max(${supportTickets.number}), 9000)::int + 1` })
      .from(supportTickets);
    const [row] = await this.db
      .insert(supportTickets)
      .values({ ...t, number: agg?.n ?? 9001 })
      .returning();
    return toTicket(row!);
  }
  async updateTicket(id: string, patch: TicketPatch) {
    const [r] = await this.db
      .update(supportTickets)
      .set(patch)
      .where(eq(supportTickets.id, id))
      .returning();
    return r ? toTicket(r) : null;
  }
  async listRecoveries() {
    return (
      await this.db
        .select()
        .from(accountRecoveries)
        .orderBy(desc(accountRecoveries.createdAt))
        .limit(500)
    ).map(toRecovery);
  }
  async findRecovery(id: string) {
    const [r] = await this.db
      .select()
      .from(accountRecoveries)
      .where(eq(accountRecoveries.id, id))
      .limit(1);
    return r ? toRecovery(r) : null;
  }
  async createRecovery(
    r: Pick<Recovery, 'userId' | 'newPhone' | 'ticketId' | 'reason' | 'requestedBy'>,
  ) {
    const [row] = await this.db.insert(accountRecoveries).values(r).returning();
    return toRecovery(row!);
  }
  async decideRecovery(id: string, status: 'approuvee' | 'refusee', decidedBy: string) {
    const [r] = await this.db
      .update(accountRecoveries)
      .set({ status, decidedBy, decidedAt: new Date() })
      .where(eq(accountRecoveries.id, id))
      .returning();
    return r ? toRecovery(r) : null;
  }
}
