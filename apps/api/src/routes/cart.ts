import { DEFAULT_SETTINGS, SenegalMobile } from '@bazila/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { accessGuard, getAuth } from '../auth/guards.js';
import { distanceKm, type Address, type CartRepo, type Kiosk } from '../cart/repo.js';
import type { CatalogRepo } from '../catalog/repo.js';
import { toCard } from './catalog.js';

export interface CartRoutesOptions {
  cart: CartRepo;
  catalog: CatalogRepo;
  jwtSecret: string;
}

const AddressBody = z.object({
  label: z.string().trim().min(1).max(40),
  type: z.enum(['home', 'office', 'warehouse', 'other']).default('home'),
  line: z.string().trim().min(5).max(200),
  landmark: z.string().trim().max(200).nullable().optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  contactPhone: SenegalMobile.nullable().optional(),
  isDefault: z.boolean().optional(),
});

const addressDto = (a: Address) => ({ ...a, createdAt: a.createdAt.toISOString() });
const kioskDto = (k: Kiosk, from?: { lat: number; lng: number }) => ({
  ...k,
  distanceKm: from ? Math.round(distanceKm(from.lat, from.lng, k.lat, k.lng) * 10) / 10 : null,
});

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
      const { landmark, lat, lng, contactPhone, isDefault, ...rest } = req.body;
      const a = await opts.cart.createAddress(getAuth(req).userId, {
        ...rest,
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
      schema: { params: z.object({ id: z.string() }), body: AddressBody.partial() },
    },
    async (req, reply) => {
      const patch = Object.fromEntries(Object.entries(req.body).filter(([, v]) => v !== undefined));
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
  const buildCart = async (userId: string) => {
    const meta = await opts.cart.getCart(userId);
    const items = await opts.cart.listItems(userId);
    const lines = [];
    const unavailable: string[] = [];
    let subtotal = 0;
    for (const it of items) {
      const p = await opts.catalog.findById(it.productId);
      if (!p || p.status !== 'active') {
        unavailable.push(it.productId);
        continue;
      }
      const qty = Math.min(it.qtyKg, Math.max(0, p.quantityKg));
      if (qty <= 0) unavailable.push(p.id);
      // Prix négocié (US-ACH-011) : valable 24 h après acceptation, sinon retour au prix catalogue
      const negotiated =
        it.negotiatedPricePerKg && it.negotiatedUntil && it.negotiatedUntil > new Date()
          ? it.negotiatedPricePerKg
          : null;
      const unitPricePerKg = negotiated ?? p.pricePerKg;
      const lineTotal = qty * unitPricePerKg;
      subtotal += lineTotal;
      lines.push({
        product: toCard(p),
        qtyKg: it.qtyKg,
        qtyAvailableKg: p.quantityKg,
        capped: qty !== it.qtyKg,
        unitPricePerKg,
        negotiated: negotiated !== null,
        negotiatedUntil:
          negotiated !== null && it.negotiatedUntil ? it.negotiatedUntil.toISOString() : null,
        lineTotal,
      });
    }
    const addresses = await opts.cart.listAddresses(userId);
    const address =
      (meta.addressId ? addresses.find((a) => a.id === meta.addressId) : undefined) ??
      addresses.find((a) => a.isDefault) ??
      null;
    const kiosk = meta.kioskId ? await opts.cart.findKiosk(meta.kioskId) : null;
    const deliveryFee =
      meta.mode === 'delivery' && lines.length ? DEFAULT_SETTINGS.deliveryFeeFcfa : 0;
    return {
      mode: meta.mode,
      address: address ? addressDto(address) : null,
      kiosk: kiosk ? kioskDto(kiosk) : null,
      lines,
      unavailable,
      summary: {
        subtotal,
        deliveryFee,
        total: subtotal + deliveryFee,
        itemCount: lines.reduce((n, l) => n + l.qtyKg, 0),
      },
      deliveryDelay: '24–48h',
      pickupDelay: 'Dès demain',
    };
  };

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
