import { ProductCategory, Region } from '@bazila/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { accessGuard, getAuth } from '../auth/guards.js';
import { effectivePrice, promoDto } from '../catalog/promo.js';
import type { CatalogFilters, CatalogRepo, ProductRecord } from '../catalog/repo.js';

export interface CatalogRoutesOptions {
  catalog: CatalogRepo;
  jwtSecret: string;
  storage?: import('../storage/s3.js').ObjectStorage | null;
  /** Producteurs bloqués par l'utilisateur connecté : leurs annonces disparaissent de ses listes. */
  blocks?: import('../moderation/repo.js').BlocksRepo;
}

const csv = <T extends z.ZodTypeAny>(item: T) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.length ? v.split(',') : Array.isArray(v) ? v : undefined),
    z.array(item).optional(),
  );
const bool = z.preprocess(
  (v) => (v === 'true' || v === '1' ? true : v === 'false' || v === '0' ? false : undefined),
  z.boolean().optional(),
);

const Query = z.object({
  q: z.string().trim().max(60).optional(),
  categories: csv(ProductCategory),
  priceMin: z.coerce.number().int().nonnegative().optional(),
  priceMax: z.coerce.number().int().nonnegative().optional(),
  minQtyKg: z.coerce.number().int().nonnegative().optional(),
  regions: csv(Region),
  certifiedOnly: bool,
  delivery: bool,
  pickup: bool,
  availableNow: bool,
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().nonnegative().default(0),
});

export const toCard = (p: ProductRecord, favs?: Set<string>) => ({
  id: p.id,
  name: p.name,
  category: p.category,
  /** Prix payé : prix bradé pendant une promotion. */
  pricePerKg: effectivePrice(p),
  promo: promoDto(p),
  harvestedAt: p.harvestedAt?.toISOString() ?? null,
  quantityKg: p.quantityKg,
  available: p.quantityKg > 0,
  region: p.producer.region,
  commune: p.producer.commune,
  certified: p.producer.isCertified,
  photoUrl: p.photoKeys[0] ? `/v1/catalog/products/${p.id}/photos/0` : null,
  ratingAvg: p.ratingAvgX10 === null ? null : p.ratingAvgX10 / 10,
  ratingCount: p.ratingCount,
  producerName: [p.producer.firstName, p.producer.lastName].filter(Boolean).join(' '),
  isFavorite: favs ? favs.has(p.id) : undefined,
});

const toDetail = (p: ProductRecord, favs?: Set<string>, blockedByMe = false) => ({
  ...toCard(p, favs),
  description: p.description,
  minOrderKg: p.minOrderKg,
  deliveryAvailable: p.deliveryAvailable,
  pickupAvailable: p.pickupAvailable,
  deliveryDelay: p.deliveryDelay,
  photoUrls: p.photoKeys.map((_, i) => `/v1/catalog/products/${p.id}/photos/${i}`),
  producer: {
    id: p.producer.id,
    name: [p.producer.firstName, p.producer.lastName].filter(Boolean).join(' '),
    initial: (p.producer.firstName ?? '?').charAt(0).toUpperCase(),
    verified: p.producer.isVerified,
    certified: p.producer.isCertified,
    yearsOnBazila: Math.max(
      0,
      Math.floor((Date.now() - p.producer.memberSince.getTime()) / (365.25 * 86_400_000)),
    ),
    memberSince: p.producer.memberSince.toISOString(),
    avatarUrl: p.producer.avatarKey ? `/v1/avatars/${p.producer.id}` : null,
    blockedByMe,
  },
});

/** Jeton optionnel : on enrichit avec les favoris si l'utilisateur est connecté. */
async function optionalUser(
  req: Parameters<typeof getAuth>[0],
  jwtSecret: string,
): Promise<string | null> {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) return null;
  const { verifyAccessToken } = await import('../auth/tokens.js');
  return verifyAccessToken(h.slice(7), jwtSecret)
    .then((c) => c.userId)
    .catch(() => null);
}

/** exactOptionalPropertyTypes : les clés absentes de la query ne doivent pas valoir `undefined`. */
const toFilters = (q: z.infer<typeof Query>): CatalogFilters =>
  Object.fromEntries(
    Object.entries(q).filter(([, v]) => v !== undefined),
  ) as unknown as CatalogFilters;

export const catalogRoutes: FastifyPluginAsyncZod<CatalogRoutesOptions> = async (app, opts) => {
  const blockedOf = async (userId: string | null) =>
    userId && opts.blocks ? await opts.blocks.blockedIds(userId) : [];
  // US-ACH-001 / US-ACH-002 · Liste et recherche (publiques, pagination par offset)
  app.get('/products', { schema: { querystring: Query } }, async (req) => {
    const userId = await optionalUser(req, opts.jwtSecret);
    const favs = userId ? await opts.catalog.favoriteIds(userId) : undefined;
    const excludeProducerIds = await blockedOf(userId);
    const { items, total } = await opts.catalog.search({
      ...toFilters(req.query),
      ...(excludeProducerIds.length ? { excludeProducerIds } : {}),
    });
    return {
      items: items.map((p) => toCard(p, favs)),
      total,
      nextOffset: req.query.offset + items.length < total ? req.query.offset + items.length : null,
    };
  });

  /** Nombre de résultats seulement, pour le CTA « Voir N résultats » (US-ACH-002). */
  app.get('/products/count', { schema: { querystring: Query } }, async (req) => {
    const excludeProducerIds = await blockedOf(await optionalUser(req, opts.jwtSecret));
    const { total } = await opts.catalog.search({
      ...toFilters(req.query),
      ...(excludeProducerIds.length ? { excludeProducerIds } : {}),
      limit: 1,
      offset: 0,
    });
    return { total };
  });

  /** Promotions en cours : mises en avant à l'ouverture de l'application. */
  app.get('/promotions', async (req) => {
    const userId = await optionalUser(req, opts.jwtSecret);
    const favs = userId ? await opts.catalog.favoriteIds(userId) : undefined;
    const blocked = new Set(await blockedOf(userId));
    const items = (await opts.catalog.listPromotions()).filter(
      (p) => p.quantityKg > 0 && !blocked.has(p.producer.id),
    );
    return { items: items.map((p) => toCard(p, favs)) };
  });

  app.get('/categories', async () => {
    const counts = await opts.catalog.categoryCounts();
    return ProductCategory.options.map((c) => ({ key: c, count: counts[c] ?? 0 }));
  });

  // US-ACH-003 · Fiche produit
  app.get(
    '/products/:id',
    { schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const p = await opts.catalog.findById(req.params.id);
      if (!p || p.status !== 'active') return reply.code(404).send({ error: 'not_found' });
      const userId = await optionalUser(req, opts.jwtSecret);
      const favs = userId ? await opts.catalog.favoriteIds(userId) : undefined;
      return toDetail(p, favs, (await blockedOf(userId)).includes(p.producer.id));
    },
  );

  // Photos produit (publiques, cache long)
  app.get(
    '/products/:id/photos/:index',
    {
      schema: {
        params: z.object({ id: z.string(), index: z.coerce.number().int().nonnegative() }),
      },
    },
    async (req, reply) => {
      if (!opts.storage) return reply.code(404).send();
      const p = await opts.catalog.findById(req.params.id);
      const key = p?.photoKeys[req.params.index];
      if (!key) return reply.code(404).send();
      const obj = await opts.storage.get(key);
      if (!obj) return reply.code(404).send();
      reply
        .header('Content-Type', obj.contentType)
        .header('Cache-Control', 'public, max-age=86400')
        // Image publique : affichée aussi par l'app native, servie depuis localhost (ADR 003).
        .header('Cross-Origin-Resource-Policy', 'cross-origin');
      return reply.send(obj.body);
    },
  );

  // US-ACH-004 · Favoris
  app.get('/favorites', { preHandler: accessGuard(opts.jwtSecret) }, async (req) => {
    const blocked = new Set(await blockedOf(getAuth(req).userId));
    const list = (await opts.catalog.listFavorites(getAuth(req).userId)).filter(
      (p) => !blocked.has(p.producer.id),
    );
    return { items: list.map((p) => ({ ...toCard(p), isFavorite: true })) };
  });
  app.put(
    '/favorites/:id',
    { preHandler: accessGuard(opts.jwtSecret), schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const p = await opts.catalog.findById(req.params.id);
      if (!p) return reply.code(404).send({ error: 'not_found' });
      await opts.catalog.addFavorite(getAuth(req).userId, req.params.id);
      return reply.code(204).send();
    },
  );
  app.delete(
    '/favorites/:id',
    { preHandler: accessGuard(opts.jwtSecret), schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      await opts.catalog.removeFavorite(getAuth(req).userId, req.params.id);
      return reply.code(204).send();
    },
  );
};
