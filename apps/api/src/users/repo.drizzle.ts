import type { Role } from '@bazila/shared';
import { and, eq, isNotNull, lt, not, like, or } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import {
  addresses,
  agentVisitRequests,
  cartItems,
  carts,
  favorites,
  kycDocuments,
  labelProgress,
  notifications,
  offers,
  passkeys,
  priceAlerts,
  products,
  rememberedDevices,
  staffCredentials,
  staffPermissions,
  userRoles,
  users,
  userBlocks,
} from '../db/schema.js';
import { anonymousFields, DELETED_PHONE_PREFIX } from './repo.js';
import type { CreateUserInput, KycDocument, ProfilePatch, UserRecord, UsersRepo } from './repo.js';

export class DrizzleUsersRepo implements UsersRepo {
  constructor(private readonly db: Db) {}

  private async hydrate(row: typeof users.$inferSelect | undefined): Promise<UserRecord | null> {
    if (!row) return null;
    const roles = await this.db
      .select({ role: userRoles.role })
      .from(userRoles)
      .where(eq(userRoles.userId, row.id));
    return {
      id: row.id,
      phone: row.phone,
      firstName: row.firstName,
      lastName: row.lastName,
      email: row.email,
      avatarKey: row.avatarKey,
      language: row.language,
      region: row.region,
      department: row.department,
      commune: row.commune,
      surfaceDha: row.surfaceHa,
      bio: row.bio,
      kycStatus: row.kycStatus,
      kycRejectionReason: row.kycRejectionReason,
      kycSubmittedAt: row.kycSubmittedAt,
      profileVisibility: row.profileVisibility,
      locationSharing: row.locationSharing,
      notificationPrefs: row.notificationPrefs,
      deletionRequestedAt: row.deletionRequestedAt,
      pinHash: row.pinHash,
      isSuspended: row.isSuspended,
      isCertified: row.isCertified,
      // user_roles n'a pas de contrainte d'unicité : un rôle inséré deux fois ne doit apparaître qu'une fois.
      roles: [...new Set(roles.map((r) => r.role as Role))],
      createdAt: row.createdAt,
    };
  }

  async findByPhone(phone: string) {
    const [row] = await this.db.select().from(users).where(eq(users.phone, phone)).limit(1);
    return this.hydrate(row);
  }
  async findById(id: string) {
    const [row] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    return this.hydrate(row);
  }
  async create(i: CreateUserInput) {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(users)
        .values({
          phone: i.phone,
          firstName: i.firstName,
          lastName: i.lastName,
          language: i.language,
        })
        .returning();
      await tx.insert(userRoles).values(i.roles.map((role) => ({ userId: row!.id, role })));
      return (await this.hydrate(row))!;
    });
  }
  async update(id: string, patch: ProfilePatch) {
    const { surfaceDha, ...rest } = patch;
    const [row] = await this.db
      .update(users)
      .set({
        ...rest,
        ...(surfaceDha !== undefined ? { surfaceHa: surfaceDha } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();
    return this.hydrate(row);
  }
  async setAvatarKey(id: string, key: string) {
    await this.update(id, { avatarKey: key });
  }
  async setPinHash(id: string, pinHash: string) {
    await this.db.update(users).set({ pinHash, updatedAt: new Date() }).where(eq(users.id, id));
  }
  async addRole(id: string, role: Role) {
    await this.db.insert(userRoles).values({ userId: id, role }).onConflictDoNothing();
  }
  async listKycDocuments(userId: string) {
    return this.db.select().from(kycDocuments).where(eq(kycDocuments.userId, userId));
  }
  async addKycDocument(d: Omit<KycDocument, 'id' | 'createdAt'>) {
    await this.db
      .delete(kycDocuments)
      .where(and(eq(kycDocuments.userId, d.userId), eq(kycDocuments.type, d.type)));
    const [row] = await this.db.insert(kycDocuments).values(d).returning();
    return row!;
  }
  async deleteKycDocument(id: string, userId: string) {
    const [row] = await this.db
      .delete(kycDocuments)
      .where(and(eq(kycDocuments.id, id), eq(kycDocuments.userId, userId)))
      .returning();
    return row ?? null;
  }
  async listAll() {
    const rows = await this.db.select().from(users).orderBy(users.createdAt);
    const out: UserRecord[] = [];
    for (const row of rows) out.push((await this.hydrate(row))!);
    return out;
  }
  async setSuspended(id: string, suspended: boolean) {
    await this.db
      .update(users)
      .set({ isSuspended: suspended, updatedAt: new Date() })
      .where(eq(users.id, id));
  }
  async setCertified(id: string, certified: boolean) {
    await this.db
      .update(users)
      .set({ isCertified: certified, updatedAt: new Date() })
      .where(eq(users.id, id));
  }
  async removeRole(id: string, role: Role) {
    await this.db.delete(userRoles).where(and(eq(userRoles.userId, id), eq(userRoles.role, role)));
  }
  async setPhone(id: string, phone: string) {
    await this.db.update(users).set({ phone, updatedAt: new Date() }).where(eq(users.id, id));
  }
  async listGrants(id: string) {
    const rows = await this.db
      .select({ permission: staffPermissions.permission })
      .from(staffPermissions)
      .where(eq(staffPermissions.userId, id));
    return rows.map((r) => r.permission).sort();
  }
  async setGrant(id: string, permission: string, on: boolean, grantedBy: string | null) {
    if (on)
      await this.db
        .insert(staffPermissions)
        .values({ userId: id, permission, grantedBy })
        .onConflictDoNothing();
    else
      await this.db
        .delete(staffPermissions)
        .where(and(eq(staffPermissions.userId, id), eq(staffPermissions.permission, permission)));
  }
  async listDeletionDue(before: Date) {
    const rows = await this.db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          isNotNull(users.deletionRequestedAt),
          lt(users.deletionRequestedAt, before),
          not(like(users.phone, `${DELETED_PHONE_PREFIX}%`)),
        ),
      );
    return rows.map((r) => r.id);
  }
  async anonymize(id: string, now: Date) {
    return this.db.transaction(async (tx) => {
      const [u] = await tx
        .select({ avatarKey: users.avatarKey })
        .from(users)
        .where(eq(users.id, id));
      if (!u) return [];
      const docs = await tx
        .delete(kycDocuments)
        .where(eq(kycDocuments.userId, id))
        .returning({ key: kycDocuments.objectKey });
      for (const t of [
        userRoles,
        staffPermissions,
        rememberedDevices,
        passkeys,
        staffCredentials,
        addresses,
        cartItems,
        carts,
        favorites,
        priceAlerts,
        labelProgress,
        notifications,
        agentVisitRequests,
      ])
        await tx.delete(t).where(eq(t.userId, id));
      await tx.delete(offers).where(or(eq(offers.buyerId, id), eq(offers.producerId, id)));
      await tx
        .delete(userBlocks)
        .where(or(eq(userBlocks.blockerId, id), eq(userBlocks.blockedId, id)));
      await tx
        .update(products)
        .set({ status: 'archived', updatedAt: now })
        .where(eq(products.producerId, id));
      const { surfaceDha, ...fields } = anonymousFields(id);
      await tx
        .update(users)
        .set({ ...fields, surfaceHa: surfaceDha, updatedAt: now })
        .where(eq(users.id, id));
      return [...(u.avatarKey ? [u.avatarKey] : []), ...docs.map((d) => d.key)];
    });
  }
}
