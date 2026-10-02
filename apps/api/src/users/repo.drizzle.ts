import type { Role } from '@bazila/shared';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { userRoles, users } from '../db/schema.js';
import type { CreateUserInput, UserRecord, UsersRepo } from './repo.js';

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
      kycStatus: row.kycStatus,
      pinHash: row.pinHash,
      roles: roles.map((r) => r.role as Role),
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
  async addRole(id: string, role: Role) {
    await this.db.insert(userRoles).values({ userId: id, role }).onConflictDoNothing();
  }
  async setPinHash(id: string, pinHash: string) {
    await this.db.update(users).set({ pinHash, updatedAt: new Date() }).where(eq(users.id, id));
  }
  async setAvatarKey(id: string, key: string) {
    await this.db
      .update(users)
      .set({ avatarKey: key, updatedAt: new Date() })
      .where(eq(users.id, id));
  }
}
