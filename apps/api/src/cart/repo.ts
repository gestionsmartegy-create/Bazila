import type { Region } from '@bazila/shared';

export interface Kiosk {
  id: string;
  name: string;
  address: string;
  commune: string | null;
  region: Region | null;
  lat: number;
  lng: number;
  openingHours: string;
  phone: string | null;
  isActive: boolean;
}

export interface Address {
  id: string;
  userId: string;
  label: string;
  type: 'home' | 'office' | 'warehouse' | 'other';
  line: string;
  landmark: string | null;
  lat: number | null;
  lng: number | null;
  /** Région et département : déterminent la zone de livraison (frais par zone). */
  region: Region | null;
  department: string | null;
  contactPhone: string | null;
  isDefault: boolean;
  createdAt: Date;
}
export type AddressInput = Omit<
  Address,
  'id' | 'userId' | 'createdAt' | 'isDefault' | 'region' | 'department'
> & {
  isDefault?: boolean;
  region?: Region | null;
  department?: string | null;
};

export interface CartMeta {
  userId: string;
  mode: 'delivery' | 'pickup';
  addressId: string | null;
  kioskId: string | null;
}
export interface CartItem {
  userId: string;
  productId: string;
  qtyKg: number;
  negotiatedPricePerKg?: number | null;
  negotiatedUntil?: Date | null;
  offerId?: string | null;
}

export interface CartRepo {
  listKiosks(): Promise<Kiosk[]>;
  findKiosk(id: string): Promise<Kiosk | null>;

  listAddresses(userId: string): Promise<Address[]>;
  findAddress(id: string, userId: string): Promise<Address | null>;
  createAddress(userId: string, a: AddressInput): Promise<Address>;
  updateAddress(id: string, userId: string, a: Partial<AddressInput>): Promise<Address | null>;
  deleteAddress(id: string, userId: string): Promise<void>;
  setDefaultAddress(id: string, userId: string): Promise<void>;

  getCart(userId: string): Promise<CartMeta>;
  setCart(userId: string, patch: Partial<Omit<CartMeta, 'userId'>>): Promise<CartMeta>;
  listItems(userId: string): Promise<CartItem[]>;
  setItem(userId: string, productId: string, qtyKg: number): Promise<void>;
  clearItems(userId: string): Promise<void>;
}

/** Distance approximative en km (équirectangulaire, suffisant à l'échelle d'une ville). */
export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const x = toRad(bLng - aLng) * Math.cos(toRad((aLat + bLat) / 2));
  const y = toRad(bLat - aLat);
  return Math.sqrt(x * x + y * y) * 6371;
}

export class MemoryCartRepo implements CartRepo {
  constructor(
    public kiosks: Kiosk[] = [],
    private addresses: Address[] = [],
    private carts = new Map<string, CartMeta>(),
    private items: CartItem[] = [],
  ) {}
  async listKiosks() {
    return this.kiosks.filter((k) => k.isActive);
  }
  async findKiosk(id: string) {
    return this.kiosks.find((k) => k.id === id) ?? null;
  }
  async listAddresses(userId: string) {
    return this.addresses
      .filter((a) => a.userId === userId)
      .sort(
        (a, b) =>
          Number(b.isDefault) - Number(a.isDefault) ||
          a.createdAt.getTime() - b.createdAt.getTime(),
      );
  }
  async findAddress(id: string, userId: string) {
    return this.addresses.find((a) => a.id === id && a.userId === userId) ?? null;
  }
  async createAddress(userId: string, a: AddressInput) {
    const first = !this.addresses.some((x) => x.userId === userId);
    const row: Address = {
      region: null,
      department: null,
      ...a,
      isDefault: a.isDefault || first,
      id: `a${this.addresses.length + 1}`,
      userId,
      createdAt: new Date(),
    };
    if (row.isDefault) this.addresses.forEach((x) => x.userId === userId && (x.isDefault = false));
    this.addresses.push(row);
    return row;
  }
  async updateAddress(id: string, userId: string, a: Partial<AddressInput>) {
    const row = await this.findAddress(id, userId);
    if (!row) return null;
    Object.assign(row, a);
    if (a.isDefault)
      this.addresses.forEach((x) => x.userId === userId && x.id !== id && (x.isDefault = false));
    return row;
  }
  async deleteAddress(id: string, userId: string) {
    const wasDefault = (await this.findAddress(id, userId))?.isDefault;
    this.addresses = this.addresses.filter((a) => !(a.id === id && a.userId === userId));
    if (wasDefault) {
      const next = this.addresses.find((a) => a.userId === userId);
      if (next) next.isDefault = true;
    }
  }
  async setDefaultAddress(id: string, userId: string) {
    this.addresses.forEach((x) => x.userId === userId && (x.isDefault = x.id === id));
  }
  async getCart(userId: string) {
    return this.carts.get(userId) ?? { userId, mode: 'delivery', addressId: null, kioskId: null };
  }
  async setCart(userId: string, patch: Partial<Omit<CartMeta, 'userId'>>) {
    const next = { ...(await this.getCart(userId)), ...patch };
    this.carts.set(userId, next);
    return next;
  }
  async listItems(userId: string) {
    return this.items.filter((i) => i.userId === userId);
  }
  async setItem(userId: string, productId: string, qtyKg: number) {
    this.items = this.items.filter((i) => !(i.userId === userId && i.productId === productId));
    if (qtyKg > 0) this.items.push({ userId, productId, qtyKg });
  }
  async clearItems(userId: string) {
    this.items = this.items.filter((i) => i.userId !== userId);
  }
}
