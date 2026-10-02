import { and, eq, gt, gte, isNull, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { otpCodes } from '../db/schema.js';
import type { OtpRecord, OtpStore } from './otp-store.js';

export class DrizzleOtpStore implements OtpStore {
  constructor(private readonly db: Db) {}

  async countIssuedSince(phone: string, since: Date) {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(otpCodes)
      .where(and(eq(otpCodes.phone, phone), gte(otpCodes.createdAt, since)));
    return row?.n ?? 0;
  }

  async findActive(phone: string, now: Date) {
    const [row] = await this.db
      .select()
      .from(otpCodes)
      .where(
        and(eq(otpCodes.phone, phone), isNull(otpCodes.consumedAt), gt(otpCodes.expiresAt, now)),
      )
      .orderBy(sql`${otpCodes.createdAt} desc`)
      .limit(1);
    return row ?? null;
  }

  async create(rec: Omit<OtpRecord, 'id'>) {
    const [row] = await this.db
      .insert(otpCodes)
      .values({
        phone: rec.phone,
        codeHash: rec.codeHash,
        attempts: rec.attempts,
        expiresAt: rec.expiresAt,
        createdAt: rec.createdAt,
      })
      .returning();
    return row!;
  }

  async incrementAttempts(id: string) {
    const [row] = await this.db
      .update(otpCodes)
      .set({ attempts: sql`${otpCodes.attempts} + 1` })
      .where(eq(otpCodes.id, id))
      .returning({ attempts: otpCodes.attempts });
    return row?.attempts ?? 0;
  }

  async consume(id: string, at: Date) {
    await this.db.update(otpCodes).set({ consumedAt: at }).where(eq(otpCodes.id, id));
  }

  async invalidateAll(phone: string, at: Date) {
    await this.db
      .update(otpCodes)
      .set({ consumedAt: at })
      .where(and(eq(otpCodes.phone, phone), isNull(otpCodes.consumedAt)));
  }
}
