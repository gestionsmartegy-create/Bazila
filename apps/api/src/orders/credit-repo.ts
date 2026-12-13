import type { PaymentStatus } from './repo.js';

/**
 * Crédit commission prépayé du producteur : registre de mouvements, le solde est leur somme.
 * - `topup` : recharge Wave / Orange Money (positif) ;
 * - `debit` : commission d'une commande prélevée sur le crédit (négatif) ;
 * - `refund` : commission prélevée rendue sur le crédit (annulation, réclamation acceptée) ;
 * - `adjustment` : correction de l'équipe, motif obligatoire (positif ou négatif).
 * Le crédit n'est pas remboursable en argent.
 */
export type CreditEntryKind = 'topup' | 'debit' | 'refund' | 'adjustment';

export interface CreditEntryRecord {
  id: string;
  producerId: string;
  /** Signé : positif = crédit ajouté, négatif = crédit consommé. */
  amountFcfa: number;
  kind: CreditEntryKind;
  commissionId: string | null;
  topupId: string | null;
  /** Clé d'unicité (`topup:<id>`, `debit:<commission>`…) : un même événement ne compte qu'une fois. */
  dedupeKey: string | null;
  note: string | null;
  byUserId: string | null;
  createdAt: Date;
}
export type NewCreditEntry = Omit<CreditEntryRecord, 'id' | 'createdAt'>;

export interface CreditTopupRecord {
  id: string;
  producerId: string;
  provider: string;
  providerRef: string | null;
  status: PaymentStatus;
  amountFcfa: number;
  launchUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}
export type NewCreditTopup = Omit<CreditTopupRecord, 'id' | 'createdAt' | 'updatedAt'>;

export interface CreditBalance {
  producerId: string;
  balanceFcfa: number;
  lastAt: Date;
}

export type AddCreditResult =
  { entry: CreditEntryRecord; balanceFcfa: number } | 'insufficient' | 'duplicate';

export interface CommissionCreditRepo {
  balance(producerId: string): Promise<number>;
  /** Les plus récents d'abord. */
  listEntries(producerId: string, limit?: number): Promise<CreditEntryRecord[]>;
  /** Producteurs ayant au moins un mouvement, avec leur solde (dernier mouvement d'abord). */
  balances(): Promise<CreditBalance[]>;
  /**
   * Ajoute un mouvement, atomiquement pour ce producteur. `floor` : refusé ('insufficient') si le
   * solde deviendrait négatif. 'duplicate' si la `dedupeKey` est déjà enregistrée.
   */
  addEntry(e: NewCreditEntry, opts?: { floor?: boolean }): Promise<AddCreditResult>;

  createTopup(t: NewCreditTopup): Promise<CreditTopupRecord>;
  findTopup(id: string): Promise<CreditTopupRecord | null>;
  findTopupByRef(providerRef: string): Promise<CreditTopupRecord | null>;
  listTopups(producerId: string): Promise<CreditTopupRecord[]>;
  updateTopup(
    id: string,
    patch: Partial<Pick<CreditTopupRecord, 'providerRef' | 'launchUrl'>>,
  ): Promise<CreditTopupRecord | null>;
  /** Passe une recharge `pending` à son statut final ; null si elle n'était plus en attente. */
  settleTopup(
    id: string,
    status: Exclude<PaymentStatus, 'pending'>,
  ): Promise<CreditTopupRecord | null>;
}

export class MemoryCommissionCreditRepo implements CommissionCreditRepo {
  entries: CreditEntryRecord[] = [];
  topups: CreditTopupRecord[] = [];
  private seq = 0;
  async balance(producerId: string) {
    return this.entries
      .filter((e) => e.producerId === producerId)
      .reduce((n, e) => n + e.amountFcfa, 0);
  }
  async listEntries(producerId: string, limit = 200) {
    return this.entries
      .filter((e) => e.producerId === producerId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id))
      .slice(0, limit);
  }
  async balances() {
    const by = new Map<string, CreditBalance>();
    for (const e of this.entries) {
      const b = by.get(e.producerId) ?? {
        producerId: e.producerId,
        balanceFcfa: 0,
        lastAt: e.createdAt,
      };
      b.balanceFcfa += e.amountFcfa;
      if (e.createdAt > b.lastAt) b.lastAt = e.createdAt;
      by.set(e.producerId, b);
    }
    return [...by.values()].sort((a, b) => b.lastAt.getTime() - a.lastAt.getTime());
  }
  async addEntry(e: NewCreditEntry, opts: { floor?: boolean } = {}): Promise<AddCreditResult> {
    if (e.dedupeKey && this.entries.some((x) => x.dedupeKey === e.dedupeKey)) return 'duplicate';
    const before = await this.balance(e.producerId);
    if (opts.floor && before + e.amountFcfa < 0) return 'insufficient';
    const entry: CreditEntryRecord = {
      ...e,
      id: `ce${String(++this.seq).padStart(6, '0')}`,
      createdAt: new Date(),
    };
    this.entries.push(entry);
    return { entry, balanceFcfa: before + e.amountFcfa };
  }
  async createTopup(t: NewCreditTopup) {
    const now = new Date();
    const row: CreditTopupRecord = {
      ...t,
      id: `ct${this.topups.length + 1}`,
      createdAt: now,
      updatedAt: now,
    };
    this.topups.push(row);
    return row;
  }
  async findTopup(id: string) {
    return this.topups.find((t) => t.id === id) ?? null;
  }
  async findTopupByRef(providerRef: string) {
    return this.topups.find((t) => t.providerRef === providerRef) ?? null;
  }
  async listTopups(producerId: string) {
    return this.topups
      .filter((t) => t.producerId === producerId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  async updateTopup(
    id: string,
    patch: Partial<Pick<CreditTopupRecord, 'providerRef' | 'launchUrl'>>,
  ) {
    const t = this.topups.find((x) => x.id === id);
    if (!t) return null;
    Object.assign(t, patch, { updatedAt: new Date() });
    return t;
  }
  async settleTopup(id: string, status: Exclude<PaymentStatus, 'pending'>) {
    const t = this.topups.find((x) => x.id === id);
    if (!t || t.status !== 'pending') return null;
    Object.assign(t, { status, updatedAt: new Date() });
    return t;
  }
}
