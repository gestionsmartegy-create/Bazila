import type { Region } from '@bazila/shared';
import { and, asc, desc, eq, ne } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { addresses, cartItems, carts, kiosks } from '../db/schema.js';
import type { Address, AddressInput, CartItem, CartMeta, CartRepo, Kiosk } from './repo.js';

const toKiosk = (r: typeof kiosks.$inferSelect): Kiosk => ({
  id: r.id,
  name: r.name,
  address: r.address,
  commune: r.commune,
  region: r.region as Region | null,
  lat: r.lat / 1e6,
  lng: r.lng / 1e6,
  openingHours: r.openingHours,
  phone: r.phone,
  isActive: r.isActive,
});
const toAddress = (r: typeof addresses.$inferSelect): Address => ({
  id: r.id,
  userId: r.userId,
  label: r.label,
  type: r.type,
  line: r.line,
  landmark: r.landmark,
  lat: r.lat === null ? null : r.lat / 1e6,
  lng: r.lng === null ? null : r.lng / 1e6,
  region: r.region as Region | null,
  department: r.department,
  contactPhone: r.contactPhone,
  isDefault: r.isDefault,
  createdAt: r.createdAt,
});
const e6 = (v: number | null | undefined) =>
  v === null || v === undefined ? null : Math.round(v * 1e6);

export class DrizzleCartRepo implements CartRepo {
  constructor(private readonly db: Db) {}

  async listKiosks() {
    return (
      await this.db.select().from(kiosks).where(eq(kiosks.isActive, true)).orderBy(asc(kiosks.name))
    ).map(toKiosk);
  }
  async findKiosk(id: string) {
    const [r] = await this.db.select().from(kiosks).where(eq(kiosks.id, id)).limit(1);
    return r ? toKiosk(r) : null;
  }

  async listAddresses(userId: string) {
    const rows = await this.db
      .select()
      .from(addresses)
      .where(eq(addresses.userId, userId))
      .orderBy(desc(addresses.isDefault), asc(addresses.createdAt));
    return rows.map(toAddress);
  }
  async findAddress(id: string, userId: string) {
    const [r] = await this.db
      .select()
      .from(addresses)
      .where(and(eq(addresses.id, id), eq(addresses.userId, userId)))
      .limit(1);
    return r ? toAddress(r) : null;
  }
  async createAddress(userId: string, a: AddressInput) {
    return this.db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: addresses.id })
        .from(addresses)
        .where(eq(addresses.userId, userId));
      const isDefault = Boolean(a.isDefault) || existing.length === 0;
      if (isDefault)
        await tx.update(addresses).set({ isDefault: false }).where(eq(addresses.userId, userId));
      const [r] = await tx
        .insert(addresses)
        .values({
          userId,
          label: a.label,
          type: a.type,
          line: a.line,
          landmark: a.landmark,
          lat: e6(a.lat),
          lng: e6(a.lng),
          region: a.region ?? null,
          department: a.department ?? null,
          contactPhone: a.contactPhone,
          isDefault,
        })
        .returning();
      return toAddress(r!);
    });
  }
  async updateAddress(id: string, userId: string, a: Partial<AddressInput>) {
    return this.db.transaction(async (tx) => {
      if (a.isDefault)
        await tx
          .update(addresses)
          .set({ isDefault: false })
          .where(and(eq(addresses.userId, userId), ne(addresses.id, id)));
      const { lat, lng, isDefault, ...rest } = a;
      const [r] = await tx
        .update(addresses)
        .set({
          ...rest,
          ...(lat !== undefined ? { lat: e6(lat) } : {}),
          ...(lng !== undefined ? { lng: e6(lng) } : {}),
          ...(isDefault !== undefined ? { isDefault } : {}),
        })
        .where(and(eq(addresses.id, id), eq(addresses.userId, userId)))
        .returning();
      return r ? toAddress(r) : null;
    });
  }
  async deleteAddress(id: string, userId: string) {
    await this.db.transaction(async (tx) => {
      const [gone] = await tx
        .delete(addresses)
        .where(and(eq(addresses.id, id), eq(addresses.userId, userId)))
        .returning({ isDefault: addresses.isDefault });
      if (gone?.isDefault) {
        const [next] = await tx
          .select({ id: addresses.id })
          .from(addresses)
          .where(eq(addresses.userId, userId))
          .orderBy(asc(addresses.createdAt))
          .limit(1);
        if (next)
          await tx.update(addresses).set({ isDefault: true }).where(eq(addresses.id, next.id));
      }
    });
  }
  async setDefaultAddress(id: string, userId: string) {
    await this.db.transaction(async (tx) => {
      await tx.update(addresses).set({ isDefault: false }).where(eq(addresses.userId, userId));
      await tx
        .update(addresses)
        .set({ isDefault: true })
        .where(and(eq(addresses.id, id), eq(addresses.userId, userId)));
    });
  }

  async getCart(userId: string): Promise<CartMeta> {
    const [r] = await this.db.select().from(carts).where(eq(carts.userId, userId)).limit(1);
    return r
      ? { userId, mode: r.mode, addressId: r.addressId, kioskId: r.kioskId }
      : { userId, mode: 'delivery', addressId: null, kioskId: null };
  }
  async setCart(userId: string, patch: Partial<Omit<CartMeta, 'userId'>>) {
    const current = await this.getCart(userId);
    const next = { ...current, ...patch };
    await this.db
      .insert(carts)
      .values({
        userId,
        mode: next.mode,
        addressId: next.addressId,
        kioskId: next.kioskId,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: carts.userId,
        set: {
          mode: next.mode,
          addressId: next.addressId,
          kioskId: next.kioskId,
          updatedAt: new Date(),
        },
      });
    return next;
  }
  async listItems(userId: string): Promise<CartItem[]> {
    const rows = await this.db.select().from(cartItems).where(eq(cartItems.userId, userId));
    return rows.map((r) => ({
      userId: r.userId,
      productId: r.productId,
      qtyKg: r.qtyKg,
      negotiatedPricePerKg: r.negotiatedPricePerKg,
      negotiatedUntil: r.negotiatedUntil,
      offerId: r.offerId,
    }));
  }
  async setItem(userId: string, productId: string, qtyKg: number) {
    if (qtyKg <= 0)
      await this.db
        .delete(cartItems)
        .where(and(eq(cartItems.userId, userId), eq(cartItems.productId, productId)));
    else
      await this.db
        .insert(cartItems)
        .values({ userId, productId, qtyKg, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: [cartItems.userId, cartItems.productId],
          set: { qtyKg, updatedAt: new Date() },
        });
  }
  async clearItems(userId: string) {
    await this.db.delete(cartItems).where(eq(cartItems.userId, userId));
  }
}
