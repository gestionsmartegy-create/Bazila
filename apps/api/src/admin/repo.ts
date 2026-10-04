import type { ProductCategory } from '@bazila/shared';
import type { MarketPrice } from '../producer/repo.js';

export interface AuditEntry {
  id: string;
  adminId: string;
  action: string;
  targetUserId: string | null;
  details: string | null;
  createdAt: Date;
}

export interface MarketPriceInput {
  productName: string;
  searchName: string;
  category: ProductCategory;
  pricePerKg: number;
  source: string;
}

export interface AdminRepo {
  log(e: Omit<AuditEntry, 'id' | 'createdAt'>): Promise<AuditEntry>;
  listAudit(targetUserId: string): Promise<AuditEntry[]>;
  getSettings(): Promise<Record<string, unknown>>;
  setSettings(values: Record<string, unknown>, adminId: string): Promise<void>;
  upsertMarketPrice(p: MarketPriceInput, adminId: string): Promise<MarketPrice>;
  countKiosks(): Promise<number>;
}

export class MemoryAdminRepo implements AdminRepo {
  audit: AuditEntry[] = [];
  settings: Record<string, unknown> = {};
  prices: MarketPrice[];
  history: { searchName: string; pricePerKg: number; at: Date }[] = [];
  constructor(prices: MarketPrice[] = []) {
    this.prices = prices;
  }
  async log(e: Omit<AuditEntry, 'id' | 'createdAt'>) {
    const row: AuditEntry = { ...e, id: `a${this.audit.length + 1}`, createdAt: new Date() };
    this.audit.push(row);
    return row;
  }
  async listAudit(targetUserId: string) {
    return this.audit
      .filter((a) => a.targetUserId === targetUserId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  async getSettings() {
    return { ...this.settings };
  }
  async setSettings(values: Record<string, unknown>) {
    Object.assign(this.settings, values);
  }
  async upsertMarketPrice(p: MarketPriceInput) {
    const prev = this.prices.find((x) => x.searchName === p.searchName);
    const trendPct =
      prev && prev.pricePerKg > 0
        ? Math.round(((p.pricePerKg - prev.pricePerKg) / prev.pricePerKg) * 100)
        : 0;
    const row: MarketPrice = { ...p, trendPct, updatedAt: new Date() };
    const i = this.prices.findIndex((x) => x.searchName === p.searchName);
    if (i >= 0) this.prices[i] = row;
    else this.prices.push(row);
    this.history.push({ searchName: p.searchName, pricePerKg: p.pricePerKg, at: row.updatedAt });
    return row;
  }
  async countKiosks() {
    return 0;
  }
}
