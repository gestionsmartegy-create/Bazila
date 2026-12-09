import { and, desc, eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { userBlocks } from '../db/schema.js';
import type { BlocksRepo } from './repo.js';

export class DrizzleBlocksRepo implements BlocksRepo {
  constructor(private db: Db) {}
  async blockedIds(blockerId: string) {
    const rows = await this.db
      .select({ id: userBlocks.blockedId })
      .from(userBlocks)
      .where(eq(userBlocks.blockerId, blockerId));
    return rows.map((r) => r.id);
  }
  async list(blockerId: string) {
    return this.db
      .select({ blockedId: userBlocks.blockedId, createdAt: userBlocks.createdAt })
      .from(userBlocks)
      .where(eq(userBlocks.blockerId, blockerId))
      .orderBy(desc(userBlocks.createdAt));
  }
  async block(blockerId: string, blockedId: string) {
    await this.db.insert(userBlocks).values({ blockerId, blockedId }).onConflictDoNothing();
  }
  async unblock(blockerId: string, blockedId: string) {
    await this.db
      .delete(userBlocks)
      .where(and(eq(userBlocks.blockerId, blockerId), eq(userBlocks.blockedId, blockedId)));
  }
}
