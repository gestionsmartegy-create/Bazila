import type { Address, CartRepo, Kiosk } from './repo.js';
import { effectivePrice } from '../catalog/promo.js';
import { distanceKm } from './repo.js';
import type { CatalogRepo } from '../catalog/repo.js';
import { toCard } from '../routes/catalog.js';

export const addressDto = (a: Address) => ({ ...a, createdAt: a.createdAt.toISOString() });
export const kioskDto = (k: Kiosk, from?: { lat: number; lng: number }) => ({
  ...k,
  distanceKm: from ? Math.round(distanceKm(from.lat, from.lng, k.lat, k.lng) * 10) / 10 : null,
});

export interface CartDeps {
  cart: CartRepo;
  catalog: CatalogRepo;
  deliveryFeeFcfa: () => Promise<number>;
}

/** Panier calculé (US-ACH-005) : lignes valorisées (prix négocié si valide), frais, indisponibles. */
export async function buildCart(deps: CartDeps, userId: string) {
  const meta = await deps.cart.getCart(userId);
  const items = await deps.cart.listItems(userId);
  const lines = [];
  const unavailable: string[] = [];
  let subtotal = 0;
  for (const it of items) {
    const p = await deps.catalog.findById(it.productId);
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
    const unitPricePerKg = negotiated ?? effectivePrice(p);
    const lineTotal = qty * unitPricePerKg;
    subtotal += lineTotal;
    lines.push({
      product: toCard(p),
      producerId: p.producerId,
      qtyKg: it.qtyKg,
      effectiveQtyKg: qty,
      qtyAvailableKg: p.quantityKg,
      capped: qty !== it.qtyKg,
      unitPricePerKg,
      negotiated: negotiated !== null,
      negotiatedUntil:
        negotiated !== null && it.negotiatedUntil ? it.negotiatedUntil.toISOString() : null,
      lineTotal,
    });
  }
  const addresses = await deps.cart.listAddresses(userId);
  const address =
    (meta.addressId ? addresses.find((a) => a.id === meta.addressId) : undefined) ??
    addresses.find((a) => a.isDefault) ??
    null;
  const kiosk = meta.kioskId ? await deps.cart.findKiosk(meta.kioskId) : null;
  const deliveryFee = meta.mode === 'delivery' && lines.length ? await deps.deliveryFeeFcfa() : 0;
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
}
export type BuiltCart = Awaited<ReturnType<typeof buildCart>>;
