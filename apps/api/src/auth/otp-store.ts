export interface OtpRecord {
  id: string;
  phone: string;
  codeHash: string;
  attempts: number;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
}

/** Persistance des OTP, implémentée par Drizzle en prod et en mémoire dans les tests. */
export interface OtpStore {
  /** Codes émis pour ce numéro depuis `since` (pour la limite de renvois). */
  countIssuedSince(phone: string, since: Date): Promise<number>;
  /** Dernier code non consommé et non expiré pour ce numéro. */
  findActive(phone: string, now: Date): Promise<OtpRecord | null>;
  create(rec: Omit<OtpRecord, 'id'>): Promise<OtpRecord>;
  incrementAttempts(id: string): Promise<number>;
  consume(id: string, at: Date): Promise<void>;
  /** Invalide tous les codes actifs du numéro (après trop d'échecs ou après succès). */
  invalidateAll(phone: string, at: Date): Promise<void>;
}

export class MemoryOtpStore implements OtpStore {
  private rows: OtpRecord[] = [];
  async countIssuedSince(phone: string, since: Date) {
    return this.rows.filter((r) => r.phone === phone && r.createdAt >= since).length;
  }
  async findActive(phone: string, now: Date) {
    return (
      [...this.rows]
        .reverse()
        .find((r) => r.phone === phone && !r.consumedAt && r.expiresAt > now) ?? null
    );
  }
  async create(rec: Omit<OtpRecord, 'id'>) {
    const row: OtpRecord = { ...rec, id: String(this.rows.length + 1) };
    this.rows.push(row);
    return row;
  }
  async incrementAttempts(id: string) {
    const r = this.rows.find((x) => x.id === id)!;
    r.attempts += 1;
    return r.attempts;
  }
  async consume(id: string, at: Date) {
    const r = this.rows.find((x) => x.id === id)!;
    r.consumedAt = at;
  }
  async invalidateAll(phone: string, at: Date) {
    for (const r of this.rows) if (r.phone === phone && !r.consumedAt) r.consumedAt = at;
  }
}
