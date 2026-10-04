import { maskPhone } from '@bazila/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { accessGuard, getAuth } from '../auth/guards.js';
import type { CatalogRepo } from '../catalog/repo.js';
import type { OfferRecord, OffersRepo, Party } from '../offers/repo.js';
import { OFFER_RULES, OfferService, type OfferError } from '../offers/service.js';
import type { UsersRepo } from '../users/repo.js';
import { toCard } from './catalog.js';

export interface OffersRoutesOptions {
  offers: OffersRepo;
  catalog: CatalogRepo;
  users: UsersRepo;
  jwtSecret: string;
  now?: () => Date;
  notify?: import('../notifications/repo.js').Notifier;
}

const ERR_STATUS: Record<OfferError, number> = {
  not_found: 404,
  forbidden: 403,
  product_unavailable: 409,
  below_min_qty: 400,
  exceeds_stock: 400,
  already_open: 409,
  closed: 409,
  not_your_turn: 409,
  invalid_price: 400,
};
const Price = z.number().int().positive().max(1_000_000);

export const offersRoutes: FastifyPluginAsyncZod<OffersRoutesOptions> = async (app, opts) => {
  const guard = accessGuard(opts.jwtSecret);
  const nameOf = async (id: string) => {
    const u = await opts.users.findById(id);
    return [u?.firstName, u?.lastName].filter(Boolean).join(' ') || 'Un utilisateur';
  };
  const svc = new OfferService(opts.offers, opts.catalog, opts.now, opts.notify, nameOf);

  const dto = async (o: OfferRecord, viewer: Party, withMessages = false) => {
    const [p, buyer, producer] = await Promise.all([
      opts.catalog.findById(o.productId),
      opts.users.findById(o.buyerId),
      opts.users.findById(o.producerId),
    ]);
    const turn: Party | null =
      o.status === 'open' ? 'producer' : o.status === 'countered' ? 'buyer' : null;
    const name = (u: typeof buyer) =>
      [u?.firstName, u?.lastName].filter(Boolean).join(' ') || (u ? maskPhone(u.phone) : '—');
    return {
      ...o,
      expiresAt: o.expiresAt.toISOString(),
      acceptedAt: o.acceptedAt?.toISOString() ?? null,
      createdAt: o.createdAt.toISOString(),
      updatedAt: o.updatedAt.toISOString(),
      product: p ? toCard(p) : null,
      buyer: {
        id: o.buyerId,
        name: name(buyer),
        initial: (buyer?.firstName ?? '?').charAt(0).toUpperCase(),
        verified: buyer?.kycStatus === 'approved',
        purchases: 0,
        rating: null as number | null,
        region: buyer?.region ?? null,
      },
      producer: {
        id: o.producerId,
        name: name(producer),
        initial: (producer?.firstName ?? '?').charAt(0).toUpperCase(),
        verified: producer?.kycStatus === 'approved',
        certified: Boolean(p?.producer.isCertified),
      },
      turn,
      isNew: turn === viewer && o.updatedAt.getTime() > Date.now() - 86_400_000,
      ...(withMessages
        ? {
            messages: (await opts.offers.listMessages(o.id)).map((m) => ({
              ...m,
              createdAt: m.createdAt.toISOString(),
            })),
          }
        : {}),
    };
  };
  const send = async (
    reply: { code: (n: number) => { send: (b: unknown) => unknown } },
    r: OfferRecord | OfferError,
    viewer: Party,
  ) =>
    typeof r === 'string' ? reply.code(ERR_STATUS[r]).send({ error: r }) : dto(r, viewer, true);

  // ---- Acheteur (US-ACH-011)
  app.post(
    '/me/offers',
    {
      preHandler: guard,
      schema: {
        body: z.object({
          productId: z.string(),
          qtyKg: z.number().int().positive().max(1_000_000),
          pricePerKg: Price,
        }),
      },
    },
    async (req, reply) => {
      const r = await svc.create(
        getAuth(req).userId,
        req.body.productId,
        req.body.qtyKg,
        req.body.pricePerKg,
      );
      if (typeof r === 'string')
        return reply.code(ERR_STATUS[r]).send({ error: r, minKg: OFFER_RULES.minKg });
      return reply.code(201).send(await dto(r, 'buyer', true));
    },
  );
  app.get('/me/offers', { preHandler: guard }, async (req) => {
    const list = await opts.offers.listForBuyer(getAuth(req).userId);
    const items = [];
    for (const o of list) items.push(await dto(await svc.refresh(o), 'buyer'));
    return { items };
  });
  app.get(
    '/me/offers/:id',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const o = await opts.offers.findById(req.params.id);
      if (!o || o.buyerId !== getAuth(req).userId)
        return reply.code(404).send({ error: 'not_found' });
      return dto(await svc.refresh(o), 'buyer', true);
    },
  );
  app.post(
    '/me/offers/:id/counter',
    {
      preHandler: guard,
      schema: { params: z.object({ id: z.string() }), body: z.object({ pricePerKg: Price }) },
    },
    async (req, reply) =>
      send(
        reply,
        await svc.counter(req.params.id, getAuth(req).userId, 'buyer', req.body.pricePerKg),
        'buyer',
      ),
  );
  app.post(
    '/me/offers/:id/accept',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) =>
      send(reply, await svc.accept(req.params.id, getAuth(req).userId, 'buyer'), 'buyer'),
  );
  app.post(
    '/me/offers/:id/cancel',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) =>
      send(reply, await svc.refuse(req.params.id, getAuth(req).userId, 'buyer'), 'buyer'),
  );

  // ---- Producteur (US-PROD-007 / 008)
  app.get('/me/producer/offers', { preHandler: guard }, async (req) => {
    const list = await opts.offers.listForProducer(getAuth(req).userId);
    const open: Awaited<ReturnType<typeof dto>>[] = [];
    const closed: Awaited<ReturnType<typeof dto>>[] = [];
    for (const raw of list) {
      const o = await svc.refresh(raw);
      (o.status === 'open' || o.status === 'countered' ? open : closed).push(
        await dto(o, 'producer'),
      );
    }
    return { open, closed: closed.slice(0, 50) };
  });
  app.get(
    '/me/producer/offers/:id',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const o = await opts.offers.findById(req.params.id);
      if (!o || o.producerId !== getAuth(req).userId)
        return reply.code(404).send({ error: 'not_found' });
      return dto(await svc.refresh(o), 'producer', true);
    },
  );
  app.post(
    '/me/producer/offers/:id/counter',
    {
      preHandler: guard,
      schema: { params: z.object({ id: z.string() }), body: z.object({ pricePerKg: Price }) },
    },
    async (req, reply) =>
      send(
        reply,
        await svc.counter(req.params.id, getAuth(req).userId, 'producer', req.body.pricePerKg),
        'producer',
      ),
  );
  app.post(
    '/me/producer/offers/:id/accept',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) =>
      send(reply, await svc.accept(req.params.id, getAuth(req).userId, 'producer'), 'producer'),
  );
  app.post(
    '/me/producer/offers/:id/refuse',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) =>
      send(reply, await svc.refuse(req.params.id, getAuth(req).userId, 'producer'), 'producer'),
  );
};
