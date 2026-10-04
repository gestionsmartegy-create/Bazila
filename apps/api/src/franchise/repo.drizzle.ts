import { desc, eq } from 'drizzle-orm';
import type { Kiosk } from '../cart/repo.js';
import type { Db } from '../db/client.js';
import { agentVisitRequests, kiosks } from '../db/schema.js';
import type { FranchiseRepo, VisitRequest } from './repo.js';

const toVisit = (r: typeof agentVisitRequests.$inferSelect): VisitRequest => ({
  ...r,
  status: r.status as VisitRequest['status'],
});

export class DrizzleFranchiseRepo implements FranchiseRepo {
  constructor(private readonly db: Db) {}
  async kioskOf(franchiseeId: string): Promise<Kiosk | null> {
    const [k] = await this.db
      .select()
      .from(kiosks)
      .where(eq(kiosks.franchiseeId, franchiseeId))
      .limit(1);
    if (!k) return null;
    return {
      id: k.id,
      name: k.name,
      address: k.address,
      commune: k.commune,
      region: k.region as Kiosk['region'],
      lat: k.lat / 1e6,
      lng: k.lng / 1e6,
      openingHours: k.openingHours,
      phone: k.phone,
      isActive: k.isActive,
    };
  }
  async listVisitRequests(userId: string) {
    return (
      await this.db
        .select()
        .from(agentVisitRequests)
        .where(eq(agentVisitRequests.userId, userId))
        .orderBy(desc(agentVisitRequests.createdAt))
    ).map(toVisit);
  }
  async listPendingVisitRequests() {
    return (
      await this.db
        .select()
        .from(agentVisitRequests)
        .where(eq(agentVisitRequests.status, 'pending'))
        .orderBy(agentVisitRequests.createdAt)
    ).map(toVisit);
  }
  async createVisitRequest(userId: string, slot: string) {
    const [row] = await this.db.insert(agentVisitRequests).values({ userId, slot }).returning();
    return toVisit(row!);
  }
  async setVisitStatus(id: string, status: VisitRequest['status']) {
    const [row] = await this.db
      .update(agentVisitRequests)
      .set({ status, decidedAt: new Date() })
      .where(eq(agentVisitRequests.id, id))
      .returning();
    return row ? toVisit(row) : null;
  }
}
