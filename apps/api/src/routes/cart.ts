import { DEFAULT_SETTINGS, Region, SENEGAL_REGIONS, SenegalMobile } from '@bazila/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { accessGuard, getAuth } from '../auth/guards.js';
import type { CartRepo } from '../cart/repo.js';
import { addressDto, buildCart as buildCartFn, kioskDto } from '../cart/build.js';
import type { CatalogRepo } from '../catalog/repo.js';

export interface CartRoutesOptions {
  cart: CartRepo;
  catalog: CatalogRepo;
  jwtSecret: string;
  settings?: import('../admin/settings.js').SettingsService;
}

const AddressBody = z.object({
  label: z.string().trim().min(1).max(40),
  type: z.enum(['home', 'office', 'warehouse', 'other']).default('home'),
  line: z.string().trim().min(5).max(200),
  landmark: z.string().trim().max(200).nullable().optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  region: Region.nullable().optional(),
  department: z.string().trim().min(1).max(60).nullable().optional(),
  contactPhone: SenegalMobile.nullable().optional(),
  isDefault: z.boolean().optional(),
});

/** Le département doit appartenir à la région choisie (référentiel `SENEGAL_REGIONS`). */
const departmentMismatch = (region?: string | null, department?: string | null) =>
  Boolean(department) &&
  !SENEGAL_REGIONS.find((r) => r.code === region)?.departments.includes(department!);

export const cartRoutes: FastifyPluginAsyncZod<CartRoutesOptions> = async (app, opts) => {
  const guard = accessGuard(opts.jwtSecret);

  // ---- Kiosques (retrait Click & Collect), triés par distance si position fournie
  app.get(
    '/kiosks',
    {
      schema: {
        querystring: z.object({
          lat: z.coerce.number().optional(),
          lng: z.coerce.number().optional(),
        }),
      },
    },
    async (req) => {
      const from =
        req.query.lat !== undefined && req.query.lng !== undefined
          ? { lat: req.query.lat, lng: req.query.lng }
          : undefined;
      const list = (await opts.cart.listKiosks()).map((k) => kioskDto(k, from));
      if (from) list.sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
      return { items: list };
    },
  );

  // ---- US-ACH-006 · Adresses
  app.get('/me/addresses', { preHandler: guard }, async (req) => ({
    items: (await opts.cart.listAddresses(getAuth(req).userId)).map(addressDto),
  }));
  app.post(
    '/me/addresses',
    { preHandler: guard, schema: { body: AddressBody } },
    async (req, reply) => {
      const { landmark, lat, lng, contactPhone, isDefault, region, department, ...rest } = req.body;
      if (departmentMismatch(region, department))
        return reply.code(400).send({ error: 'department_mismatch' });
      const a = await opts.cart.createAddress(getAuth(req).userId, {
        ...rest,
        region: region ?? null,
        department: department ?? null,
        landmark: landmark ?? null,
        lat: lat ?? null,
        lng: lng ?? null,
        contactPhone: contactPhone ?? null,
        ...(isDefault !== undefined ? { isDefault } : {}),
      });
      return reply.code(201).send(addressDto(a));
    },
  );
  app.patch(
    '/me/addresses/:id',
    {
      preHandler: guard,
      schema: {
        params: z.object({ id: z.string() }),
        body: AddressBody.extend({
          type: z.enum(['home', 'office', 'warehouse', 'other']),
        }).partial(),
      },
    },
    async (req, reply) => {
      const patch = Object.fromEntries(Object.entries(req.body).filter(([, v]) => v !== undefined));
      if (req.body.region !== undefined || req.body.department !== undefined) {
        const cur = await opts.cart.findAddress(req.params.id, getAuth(req).userId);
        if (!cur) return reply.code(404).send({ error: 'not_found' });
        const region = req.body.region !== undefined ? req.body.region : cur.region;
        // Changer de région sans préciser le département l'efface (il appartenait à l'ancienne).
        const department =
          req.body.department !== undefined
            ? req.body.department
            : region === cur.region
              ? cur.department
              : null;
        if (departmentMismatch(region, department))
          return reply.code(400).send({ error: 'department_mismatch' });
        patch.department = department;
      }
      const a = await opts.cart.updateAddress(req.params.id, getAuth(req).userId, patch);
      if (!a) return reply.code(404).send({ error: 'not_found' });
      return addressDto(a);
    },
  );
  app.delete(
    '/me/addresses/:id',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      await opts.cart.deleteAddress(req.params.id, getAuth(req).userId);
      return reply.code(204).send();
    },
  );
  app.post(
    '/me/addresses/:id/default',
    { preHandler: guard, schema: { params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const { userId } = getAuth(req);
      if (!(await opts.cart.findAddress(req.params.id, userId)))
        return reply.code(404).send({ error: 'not_found' });
      await opts.cart.setDefaultAddress(req.params.id, userId);
      return reply.code(204).send();
    },
  );

  // ---- US-ACH-005 · Panier
  const deps = {
    cart: opts.cart,
    catalog: opts.catalog,
    delivery: async () => (opts.settings ? await opts.settings.get() : DEFAULT_SETTINGS),
  };
  const buildCart = (userId: string) => buildCartFn(deps, userId);

  app.get('/me/cart', { preHandler: guard }, async (req) => buildCart(getAuth(req).userId));
  app.put(
    '/me/cart/items/:productId',
    {
      preHandler: guard,
      schema: {
        params: z.object({ productId: z.string() }),
        body: z.object({ qtyKg: z.number().int().min(0).max(100_000) }),
      },
    },
    async (req, reply) => {
      const { userId } = getAuth(req);
      if (req.body.qtyKg > 0) {
        const p = await opts.catalog.findById(req.params.productId);
        if (!p || p.status !== 'active')
          return reply.code(404).send({ error: 'product_not_found' });
      }
      await opts.cart.setItem(userId, req.params.productId, req.body.qtyKg);
      return buildCart(userId);
    },
  );
  /** Fusion du panier local (hors connexion) : les quantités s'additionnent. */
  app.post(
    '/me/cart/merge',
    {
      preHandler: guard,
      schema: {
        body: z.object({
          items: z
            .array(z.object({ productId: z.string(), qtyKg: z.number().int().positive() }))
            .max(100),
        }),
      },
    },
    async (req) => {
      const { userId } = getAuth(req);
      const current = new Map(
        (await opts.cart.listItems(userId)).map((i) => [i.productId, i.qtyKg]),
      );
      for (const it of req.body.items) {
        const p = await opts.catalog.findById(it.productId);
        if (p && p.status === 'active')
          await opts.cart.setItem(
            userId,
            it.productId,
            (current.get(it.productId) ?? 0) + it.qtyKg,
          );
      }
      return buildCart(userId);
    },
  );
  app.patch(
    '/me/cart',
    {
      preHandler: guard,
      schema: {
        body: z.object({
          mode: z.enum(['delivery', 'pickup']).optional(),
          addressId: z.string().nullable().optional(),
          kioskId: z.string().nullable().optional(),
        }),
      },
    },
    async (req, reply) => {
      const { userId } = getAuth(req);
      if (req.body.addressId && !(await opts.cart.findAddress(req.body.addressId, userId)))
        return reply.code(404).send({ error: 'address_not_found' });
      if (req.body.kioskId && !(await opts.cart.findKiosk(req.body.kioskId)))
        return reply.code(404).send({ error: 'kiosk_not_found' });
      const patch = Object.fromEntries(Object.entries(req.body).filter(([, v]) => v !== undefined));
      await opts.cart.setCart(userId, patch);
      return buildCart(userId);
    },
  );
  app.delete('/me/cart', { preHandler: guard }, async (req, reply) => {
    await opts.cart.clearItems(getAuth(req).userId);
    return reply.code(204).send();
  });
};
