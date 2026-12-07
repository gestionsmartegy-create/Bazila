import { DEFAULT_SETTINGS, ProductCategory, applyCommission } from '@bazila/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { accessGuard, getAuth } from '../auth/guards.js';
import { activePromo, promoDto } from '../catalog/promo.js';
import { matchesQuery, normalize, type ProductRecord } from '../catalog/repo.js';
import { completeness, missingForPublish, type ProducerRepo } from '../producer/repo.js';
import type { ObjectStorage } from '../storage/s3.js';
import type { UsersRepo } from '../users/repo.js';

export interface ProducerRoutesOptions {
  producer: ProducerRepo;
  offers?: import('../offers/repo.js').OffersRepo;
  orders?: import('../orders/repo.js').OrdersRepo;
  users: UsersRepo;
  storage: ObjectStorage | null;
  jwtSecret: string;
}

const Name = z.string().trim().min(2).max(80);

export const toMine = (p: ProductRecord, offersCount = 0) => ({
  id: p.id,
  name: p.name,
  category: p.category,
  description: p.description,
  pricePerKg: p.pricePerKg,
  quantityKg: p.quantityKg,
  minOrderKg: p.minOrderKg,
  deliveryAvailable: p.deliveryAvailable,
  pickupAvailable: p.pickupAvailable,
  status: p.status,
  photoUrls: p.photoKeys.map((_, i) => `/v1/catalog/products/${p.id}/photos/${i}`),
  completeness: completeness(p),
  missing: missingForPublish(p),
  ratingAvg: p.ratingAvgX10 === null ? null : p.ratingAvgX10 / 10,
  ratingCount: p.ratingCount,
  offersCount,
  harvestedAt: p.harvestedAt?.toISOString() ?? null,
  promo: promoDto(p),
  createdAt: p.createdAt.toISOString(),
});

export const producerRoutes: FastifyPluginAsyncZod<ProducerRoutesOptions> = async (app, opts) => {
  const guard = accessGuard(opts.jwtSecret);
  const requireProducer = async (req: Parameters<typeof getAuth>[0]) => {
    const u = await opts.users.findById(getAuth(req).userId);
    return u?.roles.includes('producteur') ? u : null;
  };

  // ---- US-PROD-001 · Tableau de bord
  app.get('/dashboard', { preHandler: guard }, async (req, reply) => {
    const u = await requireProducer(req);
    if (!u) return reply.code(403).send({ error: 'producer_only' });
    const mine = await opts.producer.listByProducer(u.id);
    const active = mine.filter((p) => p.status === 'active');
    const openOffers = opts.offers
      ? (await opts.offers.listForProducer(u.id)).filter(
          (o) => (o.status === 'open' || o.status === 'countered') && o.expiresAt > new Date(),
        )
      : [];
    const countFor = (id: string) => openOffers.filter((o) => o.productId === id).length;
    // Ventes (US-PROD-009/010) : net de commission ; « solde » = livrées/récupérées, « en attente » = en cours
    const myItems = opts.orders ? await opts.orders.listItemsForProducer(u.id) : [];
    const myOrders = opts.orders ? await opts.orders.listForProducer(u.id) : [];
    const statusOf = new Map(myOrders.map((o) => [o.id, o.status]));
    const net = (st: string[]) =>
      myItems
        .filter((i) => st.includes(statusOf.get(i.orderId) ?? ''))
        .reduce((n, i) => n + i.lineTotalFcfa - i.commissionFcfa, 0);
    const soldOrders = myOrders.filter((o) => o.status === 'delivered' || o.status === 'picked_up');
    const monthAgo = Date.now() - 30 * 86_400_000;
    const soldMonth = soldOrders.filter(
      (o) => (o.deliveredAt ?? o.createdAt).getTime() > monthAgo,
    ).length;
    return {
      balanceFcfa: net(['delivered', 'picked_up']),
      pendingFcfa: net(['confirmed', 'preparing', 'in_transit', 'ready_for_pickup']),
      monthChangePct: soldOrders.length
        ? Math.round((soldMonth / soldOrders.length) * 100)
        : (null as number | null),
      counts: {
        active: active.length,
        offers: openOffers.length,
        sold: soldOrders.length,
        drafts: mine.filter((p) => p.status === 'draft').length,
      },
      recent: mine
        .filter((p) => p.status !== 'archived')
        .slice(0, 3)
        .map((p) => toMine(p, countFor(p.id))),
      isEmpty: mine.length === 0,
    };
  });

  // ---- US-PROD-003 · Mes produits & brouillons
  app.get('/products', { preHandler: guard }, async (req, reply) => {
    const u = await requireProducer(req);
    if (!u) return reply.code(403).send({ error: 'producer_only' });
    const openOffers = opts.offers
      ? (await opts.offers.listForProducer(u.id)).filter(
          (o) => (o.status === 'open' || o.status === 'countered') && o.expiresAt > new Date(),
        )
      : [];
    const mine = (await opts.producer.listByProducer(u.id)).map((p) =>
      toMine(p, openOffers.filter((o) => o.productId === p.id).length),
    );
    return {
      active: mine.filter((p) => p.status === 'active' || p.status === 'paused'),
      drafts: mine.filter((p) => p.status === 'draft'),
      archived: mine.filter((p) => p.status === 'archived'),
    };
  });

  app.get(
    '/products/:id',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const p = await opts.producer.findOwned(req.params.id, getAuth(req).userId);
      if (!p) return reply.code(404).send({ error: 'not_found' });
      return toMine(p);
    },
  );

  // ---- US-PROD-004 · Brouillon : nom + catégorie
  app.post(
    '/products',
    { preHandler: guard, schema: { body: z.object({ name: Name, category: ProductCategory }) } },
    async (req, reply) => {
      const u = await requireProducer(req);
      if (!u) return reply.code(403).send({ error: 'producer_only' });
      return reply.code(201).send(toMine(await opts.producer.createDraft(u.id, req.body)));
    },
  );

  app.patch(
    '/products/:id',
    {
      preHandler: guard,
      schema: {
        params: z.object({ id: z.string() }),
        body: z
          .object({
            name: Name,
            category: ProductCategory,
            description: z.string().trim().max(300).nullable(),
            pricePerKg: z.number().int().nonnegative().max(1_000_000),
            quantityKg: z.number().int().nonnegative().max(1_000_000),
            minOrderKg: z.number().int().positive().max(100_000),
            deliveryAvailable: z.boolean(),
            pickupAvailable: z.boolean(),
            /** Date de récolte du lot en vente (périssables). */
            harvestedAt: z.coerce
              .date()
              .max(new Date(Date.now() + 86_400_000))
              .nullable(),
          })
          .partial(),
      },
    },
    async (req, reply) => {
      const patch = Object.fromEntries(Object.entries(req.body).filter(([, v]) => v !== undefined));
      const p = await opts.producer.update(req.params.id, getAuth(req).userId, patch);
      if (!p) return reply.code(404).send({ error: 'not_found' });
      return toMine(p);
    },
  );

  /**
   * Promotion : le producteur brade un invendu pour 1 à 14 jours.
   * Le prix bradé doit être inférieur au prix catalogue ; la remise est plafonnée à 70 %.
   */
  app.post(
    '/products/:id/promotion',
    {
      preHandler: guard,
      schema: {
        params: z.object({ id: z.string() }),
        body: z.object({
          pricePerKg: z.number().int().positive().max(1_000_000),
          days: z.number().int().min(1).max(14),
          note: z.string().trim().max(80).optional(),
        }),
      },
    },
    async (req, reply) => {
      const p = await opts.producer.findOwned(req.params.id, getAuth(req).userId);
      if (!p) return reply.code(404).send({ error: 'not_found' });
      if (p.status !== 'active') return reply.code(409).send({ error: 'not_active' });
      if (req.body.pricePerKg >= p.pricePerKg)
        return reply.code(400).send({ error: 'not_a_discount' });
      if (req.body.pricePerKg < Math.ceil(p.pricePerKg * 0.3))
        return reply.code(400).send({ error: 'discount_too_deep', maxPct: 70 });
      const updated = await opts.producer.update(p.id, p.producerId, {
        promoPricePerKg: req.body.pricePerKg,
        promoUntil: new Date(Date.now() + req.body.days * 86_400_000),
        promoNote: req.body.note ?? null,
      });
      return toMine(updated!);
    },
  );
  app.delete(
    '/products/:id/promotion',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const p = await opts.producer.findOwned(req.params.id, getAuth(req).userId);
      if (!p) return reply.code(404).send({ error: 'not_found' });
      if (!activePromo(p)) return toMine(p);
      const updated = await opts.producer.update(p.id, p.producerId, {
        promoPricePerKg: null,
        promoUntil: null,
        promoNote: null,
      });
      return toMine(updated!);
    },
  );

  // Photos : jusqu'à 3, la première est la vignette
  app.post(
    '/products/:id/photos',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      if (!opts.storage) return reply.code(503).send({ error: 'storage_unavailable' });
      const p = await opts.producer.findOwned(req.params.id, getAuth(req).userId);
      if (!p) return reply.code(404).send({ error: 'not_found' });
      if (p.photoKeys.length >= 3) return reply.code(409).send({ error: 'max_photos' });
      const file = await req.file({ limits: { fileSize: 3 * 1024 * 1024, files: 1 } });
      if (!file) return reply.code(400).send({ error: 'file_required' });
      if (!/^image\/(jpeg|png|webp)$/.test(file.mimetype))
        return reply.code(415).send({ error: 'unsupported_type' });
      const key = `products/${p.id}/${Date.now()}`;
      await opts.storage.put(key, await file.toBuffer(), file.mimetype);
      const updated = await opts.producer.update(p.id, p.producerId, {
        photoKeys: [...p.photoKeys, key],
      });
      return reply.code(201).send(toMine(updated!));
    },
  );
  app.delete(
    '/products/:id/photos/:index',
    {
      preHandler: guard,
      schema: {
        params: z.object({ id: z.string(), index: z.coerce.number().int().nonnegative() }),
      },
    },
    async (req, reply) => {
      const p = await opts.producer.findOwned(req.params.id, getAuth(req).userId);
      if (!p) return reply.code(404).send({ error: 'not_found' });
      const keys = p.photoKeys.filter((_, i) => i !== req.params.index);
      return toMine((await opts.producer.update(p.id, p.producerId, { photoKeys: keys }))!);
    },
  );

  // ---- US-PROD-005 · Suggestion de prix du marché pour un nom de produit
  app.get(
    '/market/suggest',
    { preHandler: guard, schema: { querystring: z.object({ name: z.string().min(2) }) } },
    async (req) => {
      const prices = await opts.producer.listMarketPrices();
      const nq = normalize(req.query.name);
      const hit = prices.find(
        (m) =>
          nq.includes(m.searchName) ||
          m.searchName.includes(nq.split(' ')[0] ?? '') ||
          matchesQuery(m.searchName, nq.split(' ')[0] ?? nq),
      );
      return hit ? { ...hit, updatedAt: hit.updatedAt.toISOString() } : null;
    },
  );

  // ---- US-PROD-006 · Récapitulatif et publication
  app.get(
    '/products/:id/summary',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const p = await opts.producer.findOwned(req.params.id, getAuth(req).userId);
      if (!p) return reply.code(404).send({ error: 'not_found' });
      const gross = p.pricePerKg * p.quantityKg;
      const { commission, net } = applyCommission(
        gross,
        DEFAULT_SETTINGS.producerCommissionPercent,
      );
      return {
        product: toMine(p),
        gross,
        commissionPercent: DEFAULT_SETTINGS.producerCommissionPercent,
        commission,
        net,
      };
    },
  );

  const setStatus =
    (status: ProductRecord['status'], allowedFrom: ProductRecord['status'][]) =>
    async (
      req: Parameters<typeof getAuth>[0],
      reply: { code: (n: number) => { send: (b: unknown) => unknown } },
    ) => {
      const p = await opts.producer.findOwned(
        (req.params as { id: string }).id,
        getAuth(req).userId,
      );
      if (!p) return reply.code(404).send({ error: 'not_found' });
      if (!allowedFrom.includes(p.status))
        return reply.code(409).send({ error: 'invalid_transition', from: p.status });
      if (status === 'active') {
        const missing = missingForPublish(p);
        if (missing.length) return reply.code(400).send({ error: 'incomplete', missing });
      }
      return toMine((await opts.producer.update(p.id, p.producerId, { status }))!);
    };
  const idParams = { params: z.object({ id: z.string() }) };
  app.post(
    '/products/:id/publish',
    { preHandler: guard, schema: idParams },
    setStatus('active', ['draft', 'paused']),
  );
  app.post(
    '/products/:id/pause',
    { preHandler: guard, schema: idParams },
    setStatus('paused', ['active']),
  );
  app.post(
    '/products/:id/archive',
    { preHandler: guard, schema: idParams },
    setStatus('archived', ['active', 'paused', 'draft']),
  );
  /** Republier un produit archivé : nouveau brouillon prérempli (US-PROD-003). */
  app.post(
    '/products/:id/republish',
    { preHandler: guard, schema: idParams },
    async (req, reply) => {
      const p = await opts.producer.findOwned(req.params.id, getAuth(req).userId);
      if (!p || p.status !== 'archived') return reply.code(404).send({ error: 'not_found' });
      const d = await opts.producer.createDraft(p.producerId, {
        name: p.name,
        category: p.category,
      });
      const copy = await opts.producer.update(d.id, p.producerId, {
        description: p.description,
        pricePerKg: p.pricePerKg,
        photoKeys: p.photoKeys,
        deliveryAvailable: p.deliveryAvailable,
        pickupAvailable: p.pickupAvailable,
      });
      return reply.code(201).send(toMine(copy!));
    },
  );
};
