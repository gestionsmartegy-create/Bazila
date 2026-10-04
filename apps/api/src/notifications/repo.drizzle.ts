import { and, count, desc, eq, isNull } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { notifications } from '../db/schema.js';
import type {
  NewNotification,
  NotificationRecord,
  NotificationsRepo,
  NotificationType,
} from './repo.js';

const toRec = (r: typeof notifications.$inferSelect): NotificationRecord => ({
  ...r,
  type: r.type as NotificationType,
});

export class DrizzleNotificationsRepo implements NotificationsRepo {
  constructor(private readonly db: Db) {}
  async create(n: NewNotification) {
    const [row] = await this.db.insert(notifications).values(n).returning();
    return toRec(row!);
  }
  async list(userId: string, limit = 100) {
    const rows = await this.db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(limit);
    return rows.map(toRec);
  }
  async unreadCount(userId: string) {
    const [row] = await this.db
      .select({ n: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
    return Number(row?.n ?? 0);
  }
  async markRead(id: string, userId: string) {
    const [row] = await this.db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(notifications.id, id),
          eq(notifications.userId, userId),
          isNull(notifications.readAt),
        ),
      )
      .returning();
    if (row) return toRec(row);
    const [existing] = await this.db
      .select()
      .from(notifications)
      .where(and(eq(notifications.id, id), eq(notifications.userId, userId)))
      .limit(1);
    return existing ? toRec(existing) : null;
  }
  async markAllRead(userId: string) {
    const rows = await this.db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
      .returning({ id: notifications.id });
    return rows.length;
  }
}
