import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { staffCredentials } from '../db/schema.js';
import {
  normalizeEmail,
  type StaffCredential,
  type StaffCredentialsRepo,
} from './staff-credentials.js';

const toCredential = (r: typeof staffCredentials.$inferSelect): StaffCredential => ({
  userId: r.userId,
  email: r.email,
  passwordHash: r.passwordHash,
  totpSecret: r.totpSecret,
  totpPendingSecret: r.totpPendingSecret,
  totpEnabledAt: r.totpEnabledAt,
  totpLastStep: r.totpLastStep,
  totpRequired: r.totpRequired,
  recoveryCodes: r.recoveryCodes ? (JSON.parse(r.recoveryCodes) as string[]) : [],
  passwordUpdatedAt: r.passwordUpdatedAt,
});

export class DrizzleStaffCredentialsRepo implements StaffCredentialsRepo {
  constructor(private readonly db: Db) {}

  async findByEmail(email: string) {
    const [row] = await this.db
      .select()
      .from(staffCredentials)
      .where(eq(staffCredentials.email, normalizeEmail(email)))
      .limit(1);
    return row ? toCredential(row) : null;
  }
  async findByUserId(userId: string) {
    const [row] = await this.db
      .select()
      .from(staffCredentials)
      .where(eq(staffCredentials.userId, userId))
      .limit(1);
    return row ? toCredential(row) : null;
  }
  async setPassword(userId: string, email: string, passwordHash: string, resetTotp: boolean) {
    const now = new Date();
    const totpReset = resetTotp
      ? {
          totpSecret: null,
          totpPendingSecret: null,
          totpEnabledAt: null,
          totpLastStep: null,
          recoveryCodes: null,
        }
      : { totpPendingSecret: null };
    await this.db
      .insert(staffCredentials)
      .values({ userId, email: normalizeEmail(email), passwordHash, passwordUpdatedAt: now })
      .onConflictDoUpdate({
        target: staffCredentials.userId,
        set: {
          email: normalizeEmail(email),
          passwordHash,
          passwordUpdatedAt: now,
          updatedAt: now,
          ...totpReset,
        },
      });
  }
  async setPendingTotp(userId: string, encryptedSecret: string) {
    await this.db
      .update(staffCredentials)
      .set({ totpPendingSecret: encryptedSecret, updatedAt: new Date() })
      .where(eq(staffCredentials.userId, userId));
  }
  async enableTotp(
    userId: string,
    encryptedSecret: string,
    recoveryHashes: string[],
    step: number,
  ) {
    const now = new Date();
    await this.db
      .update(staffCredentials)
      .set({
        totpSecret: encryptedSecret,
        totpPendingSecret: null,
        totpEnabledAt: now,
        totpLastStep: step,
        recoveryCodes: JSON.stringify(recoveryHashes),
        updatedAt: now,
      })
      .where(eq(staffCredentials.userId, userId));
  }
  async setTotpLastStep(userId: string, step: number) {
    await this.db
      .update(staffCredentials)
      .set({ totpLastStep: step, updatedAt: new Date() })
      .where(eq(staffCredentials.userId, userId));
  }
  async setRecoveryCodes(userId: string, recoveryHashes: string[]) {
    await this.db
      .update(staffCredentials)
      .set({ recoveryCodes: JSON.stringify(recoveryHashes), updatedAt: new Date() })
      .where(eq(staffCredentials.userId, userId));
  }
  async setTotpRequired(userId: string, required: boolean) {
    await this.db
      .update(staffCredentials)
      .set(
        required
          ? { totpRequired: true, updatedAt: new Date() }
          : {
              totpRequired: false,
              totpSecret: null,
              totpPendingSecret: null,
              totpEnabledAt: null,
              totpLastStep: null,
              recoveryCodes: null,
              updatedAt: new Date(),
            },
      )
      .where(eq(staffCredentials.userId, userId));
  }
}
