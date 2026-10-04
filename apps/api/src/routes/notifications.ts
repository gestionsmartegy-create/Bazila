import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { accessGuard, getAuth } from '../auth/guards.js';
import type { NotificationRecord, NotificationsRepo } from '../notifications/repo.js';

export interface NotificationsRoutesOptions {
  notifications: NotificationsRepo;
  jwtSecret: string;
}

const dto = (n: NotificationRecord) => ({
  id: n.id,
  type: n.type,
  title: n.title,
  body: n.body,
  link: n.link,
  read: n.readAt !== null,
  createdAt: n.createdAt.toISOString(),
});

/** US-NOTIF-001 · Centre de notifications (`/me/notifications` est déjà pris par les préférences, US-PROF-005). */
export const notificationsRoutes: FastifyPluginAsyncZod<NotificationsRoutesOptions> = async (
  app,
  opts,
) => {
  const guard = accessGuard(opts.jwtSecret);
  app.get('/me/inbox', { preHandler: guard }, async (req) => {
    const userId = getAuth(req).userId;
    const [items, unread] = await Promise.all([
      opts.notifications.list(userId),
      opts.notifications.unreadCount(userId),
    ]);
    return { items: items.map(dto), unread };
  });
  app.get('/me/inbox/unread', { preHandler: guard }, async (req) => ({
    unread: await opts.notifications.unreadCount(getAuth(req).userId),
  }));
  app.post('/me/inbox/read-all', { preHandler: guard }, async (req) => ({
    marked: await opts.notifications.markAllRead(getAuth(req).userId),
  }));
  app.post(
    '/me/inbox/:id/read',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const n = await opts.notifications.markRead(req.params.id, getAuth(req).userId);
      return n ? dto(n) : reply.code(404).send({ error: 'not_found' });
    },
  );
};
