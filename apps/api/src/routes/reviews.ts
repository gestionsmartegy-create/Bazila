import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { accessGuard, getAuth } from '../auth/guards.js';
import type { Notifier } from '../notifications/repo.js';
import type { OrdersRepo } from '../orders/repo.js';
import type { ProducerRepo } from '../producer/repo.js';
import type { ReviewsRepo } from '../reviews/repo.js';
import type { UsersRepo } from '../users/repo.js';

export interface ReviewsRoutesOptions {
  reviews: ReviewsRepo;
  orders: OrdersRepo;
  producer: ProducerRepo;
  users: UsersRepo;
  notify: Notifier;
  jwtSecret: string;
}
const Score = z.number().int().min(1).max(5);
const EDIT_WINDOW_MS = 7 * 86_400_000;
export const RATING_LABEL: Record<number, string> = {
  1: 'Décevant',
  2: 'Moyen',
  3: 'Bien',
  4: 'Très bien',
  5: 'Excellent',
};

/** US-ACH-012 · Une évaluation par commande livrée, modifiable 7 jours ; alimente la note produit et producteur. */
export const reviewsRoutes: FastifyPluginAsyncZod<ReviewsRoutesOptions> = async (app, opts) => {
  const guard = accessGuard(opts.jwtSecret);
  const dto = (r: NonNullable<Awaited<ReturnType<ReviewsRepo['findByOrder']>>>) => ({
    ...r,
    label: RATING_LABEL[r.rating] ?? '',
    editableUntil: new Date(r.createdAt.getTime() + EDIT_WINDOW_MS).toISOString(),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  });

  const recompute = async (productId: string, producerId: string) => {
    const list = await opts.reviews.listForProduct(productId);
    const avgX10 = list.length
      ? Math.round((list.reduce((n, r) => n + r.rating, 0) / list.length) * 10)
      : null;
    await opts.producer.update(productId, producerId, {
      ratingAvgX10: avgX10,
      ratingCount: list.length,
    });
  };

  app.get(
    '/me/orders/:id/review',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const o = await opts.orders.findById(req.params.id);
      if (!o || o.buyerId !== getAuth(req).userId)
        return reply.code(404).send({ error: 'not_found' });
      const r = await opts.reviews.findByOrder(o.id);
      return {
        review: r ? dto(r) : null,
        canReview: o.status === 'delivered' || o.status === 'picked_up',
      };
    },
  );
  app.post(
    '/me/orders/:id/review',
    {
      preHandler: guard,
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({
          rating: Score,
          quality: Score.optional(),
          quantity: Score.optional(),
          freshness: Score.optional(),
          comment: z.string().trim().max(300).optional(),
        }),
      },
    },
    async (req, reply) => {
      const o = await opts.orders.findById(req.params.id);
      if (!o || o.buyerId !== getAuth(req).userId)
        return reply.code(404).send({ error: 'not_found' });
      if (o.status !== 'delivered' && o.status !== 'picked_up')
        return reply.code(409).send({ error: 'not_delivered' });
      const existing = await opts.reviews.findByOrder(o.id);
      if (existing && Date.now() - existing.createdAt.getTime() > EDIT_WINDOW_MS)
        return reply.code(409).send({ error: 'edit_window_closed' });
      const items = await opts.orders.listItems(o.id);
      const first = items[0];
      if (!first) return reply.code(409).send({ error: 'no_items' });
      const r = await opts.reviews.upsert({
        orderId: o.id,
        buyerId: o.buyerId,
        producerId: first.producerId,
        productId: first.productId,
        rating: req.body.rating,
        quality: req.body.quality ?? null,
        quantity: req.body.quantity ?? null,
        freshness: req.body.freshness ?? null,
        comment: req.body.comment?.trim() || null,
      });
      for (const it of items) if (it.productId) await recompute(it.productId, it.producerId);
      if (!existing) {
        const buyer = await opts.users.findById(o.buyerId);
        const name = [buyer?.firstName, buyer?.lastName].filter(Boolean).join(' ') || 'Un acheteur';
        await opts.notify({
          userId: first.producerId,
          type: 'review',
          title: 'Nouvelle évaluation',
          body: `${name} vous a donné ${req.body.rating} étoile${req.body.rating > 1 ? 's' : ''} pour ${first.productName}${req.body.comment ? ` : « ${req.body.comment.trim().slice(0, 80)} »` : '.'}`,
          link: '/producer/label',
        });
      }
      return reply.code(existing ? 200 : 201).send(dto(r));
    },
  );
};
