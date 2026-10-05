import type { ProductCategory } from '@bazila/shared';

export interface StockLine {
  id: string;
  kioskId: string;
  key: string;
  productName: string;
  category: ProductCategory;
  stockKg: number;
  capacityKg: number;
  lastPricePerKg: number | null;
  updatedAt: Date;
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
  upsertStock(
    kioskId: string,
    line: {
      key: string;
      productName: string;
      category: ProductCategory;
      deltaKg: number;
      capacityKg?: number;
      lastPricePerKg?: number | null;
    },
  ): Promise<StockLine>;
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
  async upsertStock(
    kioskId: string,
    line: {
      key: string;
      productName: string;
      category: ProductCategory;
      deltaKg: number;
      capacityKg?: number;
      lastPricePerKg?: number | null;
    },
  ) {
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
        lastPricePerKg: null,
        updatedAt: new Date(),
      };
      this.stock.push(s);
    }
    s.stockKg = Math.max(0, s.stockKg + line.deltaKg);
    if (line.capacityKg !== undefined) s.capacityKg = line.capacityKg;
    if (line.lastPricePerKg !== undefined) s.lastPricePerKg = line.lastPricePerKg;
    s.updatedAt = new Date();
    return s;
  }
  async setCapacity(kioskId: string, key: string, capacityKg: number) {
    const s = this.stock.find((x) => x.kioskId === kioskId && x.key === key);
    if (!s) return null;
    s.capacityKg = capacityKg;
    return s;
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
