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

export interface SettingChange {
  key: string;
  oldValue: unknown;
  newValue: unknown;
  changedBy: string | null;
  changedAt: Date;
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
  /** Dernières entrées, toutes cibles confondues (activité de la plateforme, registre d'audit). */
  listRecentAudit(limit: number): Promise<AuditEntry[]>;
  getSettings(): Promise<Record<string, unknown>>;
  /** Écrit les valeurs et ajoute une ligne d'historique par clé réellement modifiée (API-WEB-014). */
  setSettings(values: Record<string, unknown>, adminId: string): Promise<void>;
  listSettingsHistory(limit: number): Promise<SettingChange[]>;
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
    // Plus récent d'abord ; à la même milliseconde, le dernier enregistré d'abord (tri stable).
    return this.audit
      .filter((a) => a.targetUserId === targetUserId)
      .reverse()
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  async listRecentAudit(limit: number) {
    return [...this.audit].reverse().slice(0, limit);
  }
  async getSettings() {
    return { ...this.settings };
  }
  settingsHistory: SettingChange[] = [];
  async setSettings(values: Record<string, unknown>, adminId: string) {
    for (const [key, v] of Object.entries(values)) {
      const old = key in this.settings ? this.settings[key] : null;
      if (JSON.stringify(old) === JSON.stringify(v)) continue;
      this.settingsHistory.push({
        key,
        oldValue: old,
        newValue: v,
        changedBy: adminId,
        changedAt: new Date(),
      });
      this.settings[key] = v;
    }
  }
  async listSettingsHistory(limit: number) {
    return [...this.settingsHistory].reverse().slice(0, limit);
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
