import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { authLocks, franchiseRequests, passkeys, rememberedDevices } from '../db/schema.js';
import type { LockRecord, PasskeyRecord, RememberedDevice, SessionStore } from './session-store.js';

const toPasskey = (r: typeof passkeys.$inferSelect): PasskeyRecord => ({
  id: r.id,
  userId: r.userId,
  publicKey: r.publicKey,
  counter: Number(r.counter),
  transports: r.transports ? (JSON.parse(r.transports) as string[]) : null,
  deviceName: r.deviceName,
  backedUp: r.backedUp,
  createdAt: r.createdAt,
  lastUsedAt: r.lastUsedAt,
});

export class DrizzleSessionStore implements SessionStore {
  constructor(private readonly db: Db) {}

  async createRemembered(
    d: Omit<RememberedDevice, 'id' | 'createdAt' | 'lastUsedAt' | 'revokedAt'>,
  ) {
    const [row] = await this.db
      .insert(rememberedDevices)
      .values({
        userId: d.userId,
        deviceId: d.deviceId,
        deviceName: d.deviceName,
        userAgent: d.userAgent,
        expiresAt: d.expiresAt,
      })
      .returning();
    return row!;
  }
  async findByDevice(deviceId: string, now: Date) {
    return this.db
      .select()
      .from(rememberedDevices)
      .where(
        and(
          eq(rememberedDevices.deviceId, deviceId),
          isNull(rememberedDevices.revokedAt),
          gt(rememberedDevices.expiresAt, now),
        ),
      )
      .orderBy(desc(rememberedDevices.lastUsedAt));
  }
  async createFranchiseRequest(userId: string, message: string | null) {
    const [row] = await this.db.insert(franchiseRequests).values({ userId, message }).returning();
    return { id: row!.id, status: row!.status, createdAt: row!.createdAt };
  }
  async findFranchiseRequest(userId: string) {
    const [row] = await this.db
      .select()
      .from(franchiseRequests)
      .where(eq(franchiseRequests.userId, userId))
      .orderBy(desc(franchiseRequests.createdAt))
      .limit(1);
    return row ? { id: row.id, status: row.status, createdAt: row.createdAt } : null;
  }
  async touchRemembered(id: string, at: Date) {
    await this.db
      .update(rememberedDevices)
      .set({ lastUsedAt: at })
      .where(eq(rememberedDevices.id, id));
  }
  async revokeRemembered(id: string, at: Date) {
    await this.db
      .update(rememberedDevices)
      .set({ revokedAt: at })
      .where(eq(rememberedDevices.id, id));
  }
  async listRemembered(userId: string) {
    return this.db
      .select()
      .from(rememberedDevices)
      .where(and(eq(rememberedDevices.userId, userId), isNull(rememberedDevices.revokedAt)));
  }

  async createPasskey(p: Omit<PasskeyRecord, 'createdAt' | 'lastUsedAt'>) {
    const [row] = await this.db
      .insert(passkeys)
      .values({
        id: p.id,
        userId: p.userId,
        publicKey: p.publicKey,
        counter: p.counter,
        transports: p.transports ? JSON.stringify(p.transports) : null,
        deviceName: p.deviceName,
        backedUp: p.backedUp,
      })
      .returning();
    return toPasskey(row!);
  }
  async findPasskey(id: string) {
    const [row] = await this.db.select().from(passkeys).where(eq(passkeys.id, id)).limit(1);
    return row ? toPasskey(row) : null;
  }
  async listPasskeys(userId: string) {
    const rows = await this.db.select().from(passkeys).where(eq(passkeys.userId, userId));
    return rows.map(toPasskey);
  }
  async updatePasskeyCounter(id: string, counter: number, at: Date) {
    await this.db.update(passkeys).set({ counter, lastUsedAt: at }).where(eq(passkeys.id, id));
  }
  async deletePasskey(id: string, userId: string) {
    await this.db.delete(passkeys).where(and(eq(passkeys.id, id), eq(passkeys.userId, userId)));
  }

  async getLock(phone: string) {
    const [row] = await this.db.select().from(authLocks).where(eq(authLocks.phone, phone)).limit(1);
    return row
      ? { phone: row.phone, failedCount: row.failedCount, lockedUntil: row.lockedUntil }
      : null;
  }
  async setLock(l: LockRecord) {
    await this.db
      .insert(authLocks)
      .values({
        phone: l.phone,
        failedCount: l.failedCount,
        lockedUntil: l.lockedUntil,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: authLocks.phone,
        set: { failedCount: l.failedCount, lockedUntil: l.lockedUntil, updatedAt: new Date() },
      });
  }
  async listFranchiseRequests(status: string | null) {
    const rows = await this.db
      .select()
      .from(franchiseRequests)
      .where(status ? eq(franchiseRequests.status, status as 'pending') : undefined)
      .orderBy(desc(franchiseRequests.createdAt));
    return rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      status: r.status,
      message: r.message,
      createdAt: r.createdAt,
      decidedAt: r.decidedAt,
    }));
  }
  async findFranchiseRequestById(id: string) {
    const [r] = await this.db
      .select()
      .from(franchiseRequests)
      .where(eq(franchiseRequests.id, id))
      .limit(1);
    return r
      ? {
          id: r.id,
          userId: r.userId,
          status: r.status,
          message: r.message,
          createdAt: r.createdAt,
          decidedAt: r.decidedAt,
        }
      : null;
  }
  async decideFranchiseRequest(id: string, status: 'approved' | 'rejected', at: Date) {
    await this.db
      .update(franchiseRequests)
      .set({ status, decidedAt: at })
      .where(eq(franchiseRequests.id, id));
  }
}
