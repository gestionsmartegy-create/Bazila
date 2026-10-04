export type NotificationType =
  'payment' | 'offer' | 'order_ready' | 'review' | 'price_alert' | 'label' | 'kyc' | 'system';

export interface NotificationRecord {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  readAt: Date | null;
  createdAt: Date;
}

export type NewNotification = Omit<NotificationRecord, 'id' | 'readAt' | 'createdAt'>;

export interface NotificationsRepo {
  create(n: NewNotification): Promise<NotificationRecord>;
  list(userId: string, limit?: number): Promise<NotificationRecord[]>;
  unreadCount(userId: string): Promise<number>;
  markRead(id: string, userId: string): Promise<NotificationRecord | null>;
  markAllRead(userId: string): Promise<number>;
}

/** Point d'entrée unique pour émettre une notification (les routes/services n'accèdent pas au repo). */
export type Notifier = (n: NewNotification) => Promise<void>;

export class MemoryNotificationsRepo implements NotificationsRepo {
  rows: NotificationRecord[] = [];
  async create(n: NewNotification) {
    const row: NotificationRecord = {
      ...n,
      id: `n_${this.rows.length + 1}`,
      readAt: null,
      createdAt: new Date(),
    };
    this.rows.push(row);
    return row;
  }
  async list(userId: string, limit = 100) {
    return this.rows
      .filter((r) => r.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id))
      .slice(0, limit);
  }
  async unreadCount(userId: string) {
    return this.rows.filter((r) => r.userId === userId && !r.readAt).length;
  }
  async markRead(id: string, userId: string) {
    const r = this.rows.find((x) => x.id === id && x.userId === userId);
    if (!r) return null;
    r.readAt ??= new Date();
    return r;
  }
  async markAllRead(userId: string) {
    let n = 0;
    for (const r of this.rows) {
      if (r.userId === userId && !r.readAt) {
        r.readAt = new Date();
        n++;
      }
    }
    return n;
  }
}
