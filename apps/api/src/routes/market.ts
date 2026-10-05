import { DEFAULT_SETTINGS } from '@bazila/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { accessGuard, getAuth } from '../auth/guards.js';
import { normalize } from '../catalog/repo.js';
import type { MarketRepo, PriceAlert } from '../market/repo.js';
import { ALERT_RULES, isTriggered, labelStatus } from '../market/service.js';
import type { MarketPrice, ProducerRepo } from '../producer/repo.js';
import type { UsersRepo } from '../users/repo.js';

export interface MarketRoutesOptions {
  market: MarketRepo;
  catalog: import('../catalog/repo.js').CatalogRepo;
  settings?: import('../admin/settings.js').SettingsService;
  producer: ProducerRepo;
  users: UsersRepo;
  jwtSecret: string;
  notify?: import('../notifications/repo.js').Notifier;
  orders?: import('../orders/repo.js').OrdersRepo;
}

/** Les produits « suivis » sont ceux que l'utilisateur vend (producteur) ; les autres suivent. */
const followedNames = async (producer: ProducerRepo, userId: string) => {
  const mine = await producer.listByProducer(userId);
  return new Set(
    mine.filter((p) => p.status !== 'archived').map((p) => normalize(p.name).split(' ')[0] ?? ''),
  );
};
const isFollowed = (m: MarketPrice, followed: Set<string>) =>
  [...followed].some(
    (f) => f.length > 2 && (m.searchName.startsWith(f) || f.startsWith(m.searchName)),
  );

export const marketRoutes: FastifyPluginAsyncZod<MarketRoutesOptions> = async (app, opts) => {
  const guard = accessGuard(opts.jwtSecret);
  const alertDto = (a: PriceAlert, prices: MarketPrice[]) => ({
    id: a.id,
    searchName: a.searchName,
    productName: a.productName,
    thresholdPricePerKg: a.thresholdPricePerKg,
    active: a.active,
    currentPricePerKg: prices.find((p) => p.searchName === a.searchName)?.pricePerKg ?? null,
    triggered: isTriggered(a, prices),
    createdAt: a.createdAt.toISOString(),
  });

  // ---- US-PROD-013 / US-FRA-005 · Prix du marché
  app.get('/market/prices', { preHandler: guard }, async (req) => {
    const prices = await opts.producer.listMarketPrices();
    const followed = await followedNames(opts.producer, getAuth(req).userId);
    const items = prices
      .map((m) => ({
        ...m,
        updatedAt: m.updatedAt.toISOString(),
        followed: isFollowed(m, followed),
      }))
      .sort(
        (a, b) =>
          Number(b.followed) - Number(a.followed) || Math.abs(b.trendPct) - Math.abs(a.trendPct),
      );
    const headline = [...items].sort((a, b) => b.trendPct - a.trendPct)[0] ?? null;
    // US-FRA-005 · Suroffre : volume actif publié au-delà du seuil paramétrable
    const threshold = (opts.settings ? await opts.settings.get() : DEFAULT_SETTINGS)
      .oversupplyThresholdKg;
    const top = (await opts.catalog.volumeByProduct()).find((v) => v.totalKg >= threshold) ?? null;
    const latest = prices.reduce<Date | null>(
      (acc, p) => (!acc || p.updatedAt > acc ? p.updatedAt : acc),
      null,
    );
    return {
      headline: headline
        ? {
            productName: headline.productName,
            pricePerKg: headline.pricePerKg,
            trendPct: headline.trendPct,
          }
        : null,
      items,
      source: prices[0]?.source ?? null,
      updatedAt: latest?.toISOString() ?? null,
      oversupply: top
        ? {
            productName: top.productName,
            key: top.key,
            region: top.region,
            totalKg: top.totalKg,
            thresholdKg: threshold,
          }
        : null,
    };
  });

  // ---- Alertes de prix personnelles
  app.get('/me/price-alerts', { preHandler: guard }, async (req) => {
    const prices = await opts.producer.listMarketPrices();
    return {
      items: (await opts.market.listAlerts(getAuth(req).userId)).map((a) => alertDto(a, prices)),
    };
  });
  app.post(
    '/me/price-alerts',
    {
      preHandler: guard,
      schema: {
        body: z.object({
          searchName: z.string().min(2).max(60),
          thresholdPricePerKg: z.number().int().positive().max(1_000_000),
        }),
      },
    },
    async (req, reply) => {
      const prices = await opts.producer.listMarketPrices();
      const p = prices.find((x) => x.searchName === normalize(req.body.searchName));
      if (!p) return reply.code(404).send({ error: 'unknown_product' });
      if (req.body.thresholdPricePerKg % ALERT_RULES.priceStep !== 0)
        return reply.code(400).send({ error: 'invalid_threshold', step: ALERT_RULES.priceStep });
      const userId = getAuth(req).userId;
      const existing = (await opts.market.listAlerts(userId)).find(
        (a) => a.searchName === p.searchName,
      );
      const a = existing
        ? (await opts.market.updateAlert(existing.id, userId, {
            thresholdPricePerKg: req.body.thresholdPricePerKg,
            active: true,
          }))!
        : await opts.market.createAlert({
            userId,
            searchName: p.searchName,
            productName: p.productName,
            thresholdPricePerKg: req.body.thresholdPricePerKg,
          });
      if (isTriggered(a, prices) && opts.notify) {
        await opts.notify({
          userId,
          type: 'price_alert',
          title: 'Alerte prix',
          body: `Les ${p.productName.toLowerCase()} sont à ${p.pricePerKg} FCFA/kg (${p.trendPct >= 0 ? '+' : ''}${p.trendPct}%) au ${p.source}, au-dessus de votre seuil de ${a.thresholdPricePerKg} FCFA/kg.`,
          link: '/market',
        });
        await opts.market.updateAlert(a.id, userId, { lastNotifiedAt: new Date() });
      }
      return reply.code(existing ? 200 : 201).send(alertDto(a, prices));
    },
  );
  app.patch(
    '/me/price-alerts/:id',
    {
      preHandler: guard,
      schema: { params: z.object({ id: z.string() }), body: z.object({ active: z.boolean() }) },
    },
    async (req, reply) => {
      const a = await opts.market.updateAlert(req.params.id, getAuth(req).userId, {
        active: req.body.active,
      });
      if (!a) return reply.code(404).send({ error: 'not_found' });
      return alertDto(a, await opts.producer.listMarketPrices());
    },
  );
  app.delete(
    '/me/price-alerts/:id',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const ok = await opts.market.deleteAlert(req.params.id, getAuth(req).userId);
      return reply.code(ok ? 204 : 404).send(ok ? undefined : { error: 'not_found' });
    },
  );

  // ---- US-PROD-012 · Label BAZILA
  const label = async (userId: string) => {
    const u = await opts.users.findById(userId);
    if (!u || !u.roles.includes('producteur')) return null;
    const mine = await opts.producer.listByProducer(userId);
    const rated = mine.filter((p) => p.ratingAvgX10 !== null && p.ratingCount > 0);
    const ratingX10 = rated.length
      ? Math.round(
          rated.reduce((s, p) => s + (p.ratingAvgX10 ?? 0) * p.ratingCount, 0) /
            rated.reduce((s, p) => s + p.ratingCount, 0),
        )
      : null;
    return labelStatus({
      kycApproved: u.kycStatus === 'approved',
      salesCount: opts.orders
        ? (await opts.orders.listForProducer(userId)).filter(
            (o) => o.status === 'delivered' || o.status === 'picked_up',
          ).length
        : 0,
      ratingX10,
      certified: mine.some((p) => p.producer.isCertified),
      progress: await opts.market.getLabel(userId),
    });
  };
  app.get('/me/producer/label', { preHandler: guard }, async (req, reply) => {
    const s = await label(getAuth(req).userId);
    return s ?? reply.code(403).send({ error: 'producer_only' });
  });
  app.post('/me/producer/label/training/next', { preHandler: guard }, async (req, reply) => {
    const userId = getAuth(req).userId;
    const cur = await opts.market.getLabel(userId);
    if (cur.trainingModule >= 5) return reply.code(409).send({ error: 'training_complete' });
    await opts.market.setLabel(userId, { trainingModule: cur.trainingModule + 1 });
    if (opts.notify) {
      const done = cur.trainingModule + 1;
      await opts.notify({
        userId,
        type: 'label',
        title: 'Label BAZILA',
        body:
          done >= 5
            ? 'Formation BAZILA terminée ! Prochaine étape : inspection terrain.'
            : `Module ${done} de formation complété. Plus que ${5 - done} module${5 - done > 1 ? 's' : ''} !`,
        link: '/producer/label',
      });
    }
    const s = await label(userId);
    return s ?? reply.code(403).send({ error: 'producer_only' });
  });
};
