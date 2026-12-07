import type { ProductCategory } from '@bazila/shared';

export interface StockLine {
  id: string;
  kioskId: string;
  key: string;
  productName: string;
  category: ProductCategory;
  stockKg: number;
  capacityKg: number;
  /** Seuil minimum : en dessous, alerte de rupture. */
  minKg: number;
  /** Récolte du lot le plus ancien encore en stock (null si inconnue ou stock vide). */
  harvestedAt: Date | null;
  /** Délai pour écouler le lot ; null = délai par défaut de la catégorie. */
  sellWithinDays: number | null;
  alertedAt: Date | null;
  lastPricePerKg: number | null;
  updatedAt: Date;
}
export interface StockInput {
  key: string;
  productName: string;
  category: ProductCategory;
  deltaKg: number;
  capacityKg?: number;
  minKg?: number;
  lastPricePerKg?: number | null;
  /** Récolte du lot reçu : garde la plus ancienne tant que le stock n'est pas vide. */
  harvestedAt?: Date | null;
}
export interface StockPatch {
  capacityKg?: number | undefined;
  minKg?: number | undefined;
  sellWithinDays?: number | null | undefined;
  harvestedAt?: Date | null | undefined;
  alertedAt?: Date | null | undefined;
}
export interface StockMovement {
  id: string;
  kioskId: string;
  key: string;
  deltaKg: number;
  reason: 'reception' | 'counter_sale' | 'adjustment';
  note: string | null;
  orderId: string | null;
  byUserId: string | null;
  createdAt: Date;
}
export interface SaleItem {
  key: string;
  productName: string;
  category: ProductCategory;
  qtyKg: number;
  pricePerKg: number;
  lineTotalFcfa: number;
}
export interface CounterSale {
  id: string;
  kioskId: string;
  byUserId: string;
  items: SaleItem[];
  totalFcfa: number;
  method: 'cash' | 'wave' | 'orange_money';
  customerPhone: string | null;
  createdAt: Date;
}

export interface KioskRepo {
  listStock(kioskId: string): Promise<StockLine[]>;
  /** Stock de tout le réseau (vue Control Room). */
  listAllStock(): Promise<StockLine[]>;
  upsertStock(kioskId: string, line: StockInput): Promise<StockLine>;
  updateLine(kioskId: string, key: string, patch: StockPatch): Promise<StockLine | null>;
  setCapacity(kioskId: string, key: string, capacityKg: number): Promise<StockLine | null>;
  addMovement(m: Omit<StockMovement, 'id' | 'createdAt'>): Promise<StockMovement>;
  listMovements(kioskId: string, from: Date, to: Date): Promise<StockMovement[]>;
  createSale(s: Omit<CounterSale, 'id' | 'createdAt'>): Promise<CounterSale>;
  listSales(kioskId: string, from: Date, to: Date): Promise<CounterSale[]>;
}

export class MemoryKioskRepo implements KioskRepo {
  stock: StockLine[] = [];
  movements: StockMovement[] = [];
  sales: CounterSale[] = [];
  async listStock(kioskId: string) {
    return this.stock
      .filter((s) => s.kioskId === kioskId)
      .sort((a, b) => a.productName.localeCompare(b.productName));
  }
  async listAllStock() {
    return [...this.stock];
  }
  async upsertStock(kioskId: string, line: StockInput) {
    let s = this.stock.find((x) => x.kioskId === kioskId && x.key === line.key);
    if (!s) {
      s = {
        id: `st${this.stock.length + 1}`,
        kioskId,
        key: line.key,
        productName: line.productName,
        category: line.category,
        stockKg: 0,
        capacityKg: line.capacityKg ?? 200,
        minKg: line.minKg ?? 20,
        harvestedAt: null,
        sellWithinDays: null,
        alertedAt: null,
        lastPricePerKg: null,
        updatedAt: new Date(),
      };
      this.stock.push(s);
    }
    const before = s.stockKg;
    s.stockKg = Math.max(0, s.stockKg + line.deltaKg);
    if (s.stockKg === 0) s.harvestedAt = null;
    else if (line.harvestedAt && line.deltaKg > 0)
      s.harvestedAt =
        before > 0 && s.harvestedAt && s.harvestedAt < line.harvestedAt
          ? s.harvestedAt
          : line.harvestedAt;
    if (line.capacityKg !== undefined) s.capacityKg = line.capacityKg;
    if (line.minKg !== undefined) s.minKg = line.minKg;
    if (line.lastPricePerKg !== undefined) s.lastPricePerKg = line.lastPricePerKg;
    s.updatedAt = new Date();
    return s;
  }
  async updateLine(kioskId: string, key: string, patch: StockPatch) {
    const s = this.stock.find((x) => x.kioskId === kioskId && x.key === key);
    if (!s) return null;
    for (const [k, v] of Object.entries(patch)) if (v !== undefined) Object.assign(s, { [k]: v });
    return s;
  }
  async setCapacity(kioskId: string, key: string, capacityKg: number) {
    return this.updateLine(kioskId, key, { capacityKg });
  }
  async addMovement(m: Omit<StockMovement, 'id' | 'createdAt'>) {
    const row: StockMovement = {
      ...m,
      id: `mv${this.movements.length + 1}`,
      createdAt: new Date(),
    };
    this.movements.push(row);
    return row;
  }
  async listMovements(kioskId: string, from: Date, to: Date) {
    return this.movements.filter(
      (m) => m.kioskId === kioskId && m.createdAt >= from && m.createdAt < to,
    );
  }
  async createSale(s: Omit<CounterSale, 'id' | 'createdAt'>) {
    const row: CounterSale = { ...s, id: `cs${this.sales.length + 1}`, createdAt: new Date() };
    this.sales.push(row);
    return row;
  }
  async listSales(kioskId: string, from: Date, to: Date) {
    return this.sales
      .filter((s) => s.kioskId === kioskId && s.createdAt >= from && s.createdAt < to)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
}
