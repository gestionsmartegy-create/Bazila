/** Modération par les utilisateurs (règle App Store 1.2) : blocages. Les signalements deviennent des tickets de support. */
export interface BlockRecord {
  blockedId: string;
  createdAt: Date;
}

export interface BlocksRepo {
  /** Identifiants que l'utilisateur a bloqués. */
  blockedIds(blockerId: string): Promise<string[]>;
  list(blockerId: string): Promise<BlockRecord[]>;
  block(blockerId: string, blockedId: string): Promise<void>;
  unblock(blockerId: string, blockedId: string): Promise<void>;
}

export class MemoryBlocksRepo implements BlocksRepo {
  rows: { blockerId: string; blockedId: string; createdAt: Date }[] = [];
  async blockedIds(blockerId: string) {
    return this.rows.filter((r) => r.blockerId === blockerId).map((r) => r.blockedId);
  }
  async list(blockerId: string) {
    return this.rows
      .filter((r) => r.blockerId === blockerId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map(({ blockedId, createdAt }) => ({ blockedId, createdAt }));
  }
  async block(blockerId: string, blockedId: string) {
    if (!this.rows.some((r) => r.blockerId === blockerId && r.blockedId === blockedId))
      this.rows.push({ blockerId, blockedId, createdAt: new Date() });
  }
  async unblock(blockerId: string, blockedId: string) {
    this.rows = this.rows.filter((r) => !(r.blockerId === blockerId && r.blockedId === blockedId));
  }
}
