import { desc, eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { kioskChecks, kiosks } from '../db/schema.js';
import type {
  CheckState,
  KioskCheck,
  KioskNetworkRepo,
  KioskStep,
  NetworkKiosk,
  NetworkPatch,
  NetworkStatus,
  NewNetworkKiosk,
} from './repo.js';

export class DrizzleKioskNetworkRepo implements KioskNetworkRepo {
  constructor(private readonly db: Db) {}
  private async hydrate(rows: (typeof kiosks.$inferSelect)[]): Promise<NetworkKiosk[]> {
    const checks = await this.db.select().from(kioskChecks);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      address: r.address,
      commune: r.commune,
      region: r.region,
      lat: r.lat,
      lng: r.lng,
      phone: r.phone,
      franchiseeId: r.franchiseeId,
      isActive: r.isActive,
      networkStatus: r.networkStatus as NetworkStatus,
      activatedAt: r.activatedAt,
      followUpUntil: r.followUpUntil,
      surveillanceReason: r.surveillanceReason,
      ninea: r.ninea,
      createdAt: r.createdAt,
      checks: checks
        .filter((c) => c.kioskId === r.id)
        .map((c): KioskCheck => ({
          step: c.step as KioskStep,
          state: c.state as CheckState,
          note: c.note,
          byUserId: c.byUserId,
          updatedAt: c.updatedAt,
        })),
    }));
  }
  async list() {
    return this.hydrate(await this.db.select().from(kiosks).orderBy(desc(kiosks.createdAt)));
  }
  async find(id: string) {
    const rows = await this.db.select().from(kiosks).where(eq(kiosks.id, id)).limit(1);
    return (await this.hydrate(rows))[0] ?? null;
  }
  async create(k: NewNetworkKiosk) {
    const [row] = await this.db
      .insert(kiosks)
      .values({ ...k, lat: 0, lng: 0, isActive: false, networkStatus: 'a_valider' })
      .returning();
    return (await this.hydrate([row!]))[0]!;
  }
  async setCheck(
    kioskId: string,
    step: KioskStep,
    state: CheckState,
    note: string | null,
    byUserId: string,
  ) {
    await this.db
      .insert(kioskChecks)
      .values({ kioskId, step, state, note, byUserId })
      .onConflictDoUpdate({
        target: [kioskChecks.kioskId, kioskChecks.step],
        set: { state, note, byUserId, updatedAt: new Date() },
      });
  }
  async update(id: string, patch: NetworkPatch) {
    const [row] = await this.db.update(kiosks).set(patch).where(eq(kiosks.id, id)).returning();
    return row ? ((await this.hydrate([row]))[0] ?? null) : null;
  }
}
