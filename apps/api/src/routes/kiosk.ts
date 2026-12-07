import { ProductCategory, SenegalMobile, applyCommission } from '@bazila/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { SettingsService } from '../admin/settings.js';
import { accessGuard, getAuth } from '../auth/guards.js';
import { normalize } from '../catalog/repo.js';
import type { FranchiseRepo } from '../franchise/repo.js';
import { alertsOf, freshnessOf, levelOf } from '../kiosk/alerts.js';
import type { KioskRepo, StockLine } from '../kiosk/repo.js';
import type { Notifier } from '../notifications/repo.js';
import type { OrdersRepo } from '../orders/repo.js';
import type { SmsProvider } from '../sms/provider.js';
import type { UsersRepo } from '../users/repo.js';

export interface KioskRoutesOptions {
  kiosk: KioskRepo;
  franchise: FranchiseRepo;
  orders: OrdersRepo;
  users: UsersRepo;
  settings: SettingsService;
  sms: SmsProvider;
  notify?: Notifier;
  jwtSecret: string;
}

export const stockKey = (name: string) => normalize(name).split(' ')[0] ?? normalize(name);
export { levelOf };

/** Ligne de stock exposée (franchisé et Control Room). */
export const stockDto = (s: StockLine) => {
  const f = freshnessOf(s);
  return {
    key: s.key,
    productName: s.productName,
    category: s.category,
    stockKg: s.stockKg,
    capacityKg: s.capacityKg,
    minKg: s.minKg,
    lastPricePerKg: s.lastPricePerKg,
    level: levelOf(s),
    missingKg: Math.max(0, s.capacityKg - s.stockKg),
    harvestedAt: s.harvestedAt?.toISOString() ?? null,
    sellWithinDays: s.sellWithinDays,
    sellBy: f?.sellBy.toISOString() ?? null,
    freshness: f?.state ?? null,
    daysLeft: f?.daysLeft ?? null,
    alerts: alertsOf(s),
    updatedAt: s.updatedAt.toISOString(),
  };
};

/**
 * Alerte automatique au franchisé quand une ligne passe sous son seuil minimum
 * (une fois par passage : l'alerte se réarme quand le stock remonte au-dessus du seuil).
 */
export const checkThreshold = async (
  kiosk: KioskRepo,
  notify: Notifier | undefined,
  operatorId: string | null,
  line: StockLine,
) => {
  if (line.stockKg >= line.minKg) {
    if (line.alertedAt) await kiosk.updateLine(line.kioskId, line.key, { alertedAt: null });
    return;
  }
  if (line.alertedAt) return;
  await kiosk.updateLine(line.kioskId, line.key, { alertedAt: new Date() });
  if (notify && operatorId)
    await notify({
      userId: operatorId,
      type: 'system',
      title: line.stockKg <= 0 ? 'Rupture de stock' : 'Stock sous le seuil',
      body:
        line.stockKg <= 0
          ? `${line.productName} est en rupture. Commandez un réassort.`
          : `${line.productName} : ${line.stockKg} kg restants, seuil fixé à ${line.minKg} kg.`,
      link: '/franchise/stock',
    });
};
const dayBounds = (date?: string) => {
  const d = date ? new Date(`${date}T00:00:00`) : new Date();
  const from = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return { from, to: new Date(from.getTime() + 86_400_000) };
};

/** US-FRA-001 (compléments), US-FRA-003 stock, US-FRA-004 rapport du jour, US-FRA-007 vente au comptoir. */
export const kioskRoutes: FastifyPluginAsyncZod<KioskRoutesOptions> = async (app, opts) => {
  const guard = accessGuard(opts.jwtSecret);
  const ctx = async (req: Parameters<typeof getAuth>[0]) => {
    const u = await opts.users.findById(getAuth(req).userId);
    if (!u?.roles.includes('franchise')) return { error: 403 as const, code: 'franchise_only' };
    const k = await opts.franchise.kioskOf(u.id);
    if (!k) return { error: 404 as const, code: 'no_kiosk' };
    return { u, k };
  };

  // ---- Stock
  app.get('/me/franchise/stock', { preHandler: guard }, async (req, reply) => {
    const c = await ctx(req);
    if ('error' in c) return reply.code(c.error).send({ error: c.code });
    const items = (await opts.kiosk.listStock(c.k.id)).map(stockDto);
    return {
      items,
      alerts: items.filter((i) => i.level !== 'ok' || i.alerts.length).length,
    };
  });
  app.post(
    '/me/franchise/stock',
    {
      preHandler: guard,
      schema: {
        body: z.object({
          productName: z.string().trim().min(2).max(60),
          category: ProductCategory,
          stockKg: z.number().int().nonnegative().max(100_000).default(0),
          capacityKg: z.number().int().positive().max(100_000).default(200),
          minKg: z.number().int().nonnegative().max(100_000).default(20),
          harvestedAt: z.coerce
            .date()
            .max(new Date(Date.now() + 86_400_000))
            .optional(),
          sellWithinDays: z.number().int().min(1).max(365).optional(),
        }),
      },
    },
    async (req, reply) => {
      const c = await ctx(req);
      if ('error' in c) return reply.code(c.error).send({ error: c.code });
      const line = await opts.kiosk.upsertStock(c.k.id, {
        key: stockKey(req.body.productName),
        productName: req.body.productName,
        category: req.body.category,
        deltaKg: req.body.stockKg,
        capacityKg: req.body.capacityKg,
        minKg: req.body.minKg,
        harvestedAt: req.body.harvestedAt ?? null,
      });
      if (req.body.sellWithinDays)
        await opts.kiosk.updateLine(c.k.id, line.key, { sellWithinDays: req.body.sellWithinDays });
      if (req.body.stockKg)
        await opts.kiosk.addMovement({
          kioskId: c.k.id,
          key: line.key,
          deltaKg: req.body.stockKg,
          reason: 'adjustment',
          note: 'Stock initial',
          orderId: null,
          byUserId: c.u.id,
        });
      const fresh = (await opts.kiosk.listStock(c.k.id)).find((x) => x.key === line.key) ?? line;
      return reply.code(201).send(stockDto(fresh));
    },
  );
  app.patch(
    '/me/franchise/stock/:key',
    {
      preHandler: guard,
      schema: {
        params: z.object({ key: z.string() }),
        body: z
          .object({
            capacityKg: z.number().int().positive().max(100_000),
            minKg: z.number().int().nonnegative().max(100_000),
            sellWithinDays: z.number().int().min(1).max(365).nullable(),
          })
          .partial()
          .refine((b) => Object.keys(b).length > 0, 'vide'),
      },
    },
    async (req, reply) => {
      const c = await ctx(req);
      if ('error' in c) return reply.code(c.error).send({ error: c.code });
      const line = await opts.kiosk.updateLine(c.k.id, req.params.key, req.body);
      if (!line) return reply.code(404).send({ error: 'not_found' });
      await checkThreshold(opts.kiosk, opts.notify, c.u.id, line);
      return stockDto(line);
    },
  );
  app.post(
    '/me/franchise/stock/:key/adjust',
    {
      preHandler: guard,
      schema: {
        params: z.object({ key: z.string() }),
        body: z.object({
          deltaKg: z
            .number()
            .int()
            .refine((n) => n !== 0, 'non nul'),
          note: z.string().trim().min(3).max(120),
          /** Réception d'un lot : date de récolte indiquée par le producteur ou le kiosque. */
          harvestedAt: z.coerce
            .date()
            .max(new Date(Date.now() + 86_400_000))
            .optional(),
        }),
      },
    },
    async (req, reply) => {
      const c = await ctx(req);
      if ('error' in c) return reply.code(c.error).send({ error: c.code });
      const existing = (await opts.kiosk.listStock(c.k.id)).find((s) => s.key === req.params.key);
      if (!existing) return reply.code(404).send({ error: 'not_found' });
      const delta = Math.max(-existing.stockKg, req.body.deltaKg);
      const line = await opts.kiosk.upsertStock(c.k.id, {
        key: existing.key,
        productName: existing.productName,
        category: existing.category,
        deltaKg: delta,
        harvestedAt: req.body.harvestedAt ?? null,
      });
      await opts.kiosk.addMovement({
        kioskId: c.k.id,
        key: existing.key,
        deltaKg: delta,
        reason: delta > 0 && req.body.harvestedAt ? 'reception' : 'adjustment',
        note: req.body.note,
        orderId: null,
        byUserId: c.u.id,
      });
      await checkThreshold(opts.kiosk, opts.notify, c.u.id, line);
      return stockDto(line);
    },
  );

  // ---- Vente au comptoir
  app.post(
    '/me/franchise/sales',
    {
      preHandler: guard,
      schema: {
        body: z.object({
          items: z
            .array(
              z.object({
                key: z.string(),
                qtyKg: z.number().int().positive().max(10_000),
                pricePerKg: z.number().int().positive().max(1_000_000),
              }),
            )
            .min(1)
            .max(20),
          method: z.enum(['cash', 'wave', 'orange_money']),
          customerPhone: SenegalMobile.optional(),
        }),
      },
    },
    async (req, reply) => {
      const c = await ctx(req);
      if ('error' in c) return reply.code(c.error).send({ error: c.code });
      const stock = await opts.kiosk.listStock(c.k.id);
      const items = [];
      for (const it of req.body.items) {
        const s = stock.find((x) => x.key === it.key);
        if (!s) return reply.code(404).send({ error: 'unknown_product', key: it.key });
        if (it.qtyKg > s.stockKg)
          return reply
            .code(409)
            .send({ error: 'insufficient_stock', key: it.key, stockKg: s.stockKg });
        items.push({
          key: s.key,
          productName: s.productName,
          category: s.category,
          qtyKg: it.qtyKg,
          pricePerKg: it.pricePerKg,
          lineTotalFcfa: it.qtyKg * it.pricePerKg,
        });
      }
      const total = items.reduce((n, i) => n + i.lineTotalFcfa, 0);
      const sale = await opts.kiosk.createSale({
        kioskId: c.k.id,
        byUserId: c.u.id,
        items,
        totalFcfa: total,
        method: req.body.method,
        customerPhone: req.body.customerPhone ?? null,
      });
      for (const i of items) {
        const after = await opts.kiosk.upsertStock(c.k.id, {
          key: i.key,
          productName: i.productName,
          category: i.category,
          deltaKg: -i.qtyKg,
          lastPricePerKg: i.pricePerKg,
        });
        await checkThreshold(opts.kiosk, opts.notify, c.u.id, after);
        await opts.kiosk.addMovement({
          kioskId: c.k.id,
          key: i.key,
          deltaKg: -i.qtyKg,
          reason: 'counter_sale',
          note: null,
          orderId: null,
          byUserId: c.u.id,
        });
      }
      if (req.body.customerPhone)
        await opts.sms.send(
          req.body.customerPhone,
          `BAZILA ${c.k.name} : reçu de ${total.toLocaleString('fr-FR')} FCFA (${items.map((i) => `${i.qtyKg} kg ${i.productName}`).join(', ')}). Merci !`,
        );
      return reply.code(201).send({
        id: sale.id,
        totalFcfa: total,
        items,
        method: sale.method,
        createdAt: sale.createdAt.toISOString(),
        paymentQr:
          req.body.method === 'cash'
            ? null
            : `bazila:pay:${req.body.method}:${c.k.id}:${total}:${sale.id}`,
      });
    },
  );

  // ---- Rapport du jour
  app.get(
    '/me/franchise/report',
    {
      preHandler: guard,
      schema: {
        querystring: z.object({
          date: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/)
            .optional(),
        }),
      },
    },
    async (req, reply) => {
      const c = await ctx(req);
      if ('error' in c) return reply.code(c.error).send({ error: c.code });
      const { from, to } = dayBounds(req.query.date);
      const [sales, kioskOrders, movements] = await Promise.all([
        opts.kiosk.listSales(c.k.id, from, to),
        opts.orders.listForKiosk(c.k.id),
        opts.kiosk.listMovements(c.k.id, from, to),
      ]);
      const pickups = kioskOrders.filter(
        (o) =>
          o.status === 'picked_up' && o.deliveredAt && o.deliveredAt >= from && o.deliveredAt < to,
      );
      const revenue = sales.reduce((n, s) => n + s.totalFcfa, 0);
      const s = await opts.settings.get();
      const top = new Map<
        string,
        { productName: string; category: string; kg: number; fcfa: number }
      >();
      for (const sale of sales)
        for (const i of sale.items) {
          const e = top.get(i.key) ?? {
            productName: i.productName,
            category: i.category,
            kg: 0,
            fcfa: 0,
          };
          e.kg += i.qtyKg;
          e.fcfa += i.lineTotalFcfa;
          top.set(i.key, e);
        }
      const phones = new Set(sales.map((x) => x.customerPhone).filter(Boolean));
      return {
        date: from.toISOString().slice(0, 10),
        kiosk: c.k.name,
        ordersHandled: sales.length + pickups.length,
        revenueFcfa: revenue,
        clientsServed:
          pickups.length +
          Math.max(
            sales.length -
              (sales.length - (sales.filter((x) => !x.customerPhone).length + phones.size)),
            0,
          ),
        ratingOfDay: null as number | null,
        topProducts: [...top.values()].sort((a, b) => b.fcfa - a.fcfa).slice(0, 3),
        commission: {
          percent: s.franchiseCommissionPercent,
          amountFcfa: applyCommission(revenue, s.franchiseCommissionPercent).commission,
          baseFcfa: revenue,
        },
        pickupsFcfa: pickups.reduce((n, o) => n + o.totalFcfa, 0),
        adjustments: movements
          .filter((m) => m.reason === 'adjustment')
          .map((m) => ({
            key: m.key,
            deltaKg: m.deltaKg,
            note: m.note,
            at: m.createdAt.toISOString(),
          })),
        sales: sales.map((x) => ({
          id: x.id,
          totalFcfa: x.totalFcfa,
          method: x.method,
          items: x.items.map((i) => `${i.qtyKg} kg ${i.productName}`).join(', '),
          at: x.createdAt.toISOString(),
        })),
      };
    },
  );
};
