import type { PaymentStatus } from './repo.js';

/**
 * Commission d'une vente payée à la livraison, réglée par le producteur pour valider la commande.
 * - `due` : à payer avant `dueBy`, sinon la commande est annulée ;
 * - `paid` : réglée, acquise à la plateforme ;
 * - `void` : la commande s'est arrêtée avant le paiement, rien n'est dû ;
 * - `claimed` : le producteur dit que la livraison n'a pas eu lieu, l'équipe tranche ;
 * - `to_refund` → `refunded` : commission à rendre au producteur (annulation, réclamation acceptée).
 */
export type CashCommissionStatus = 'due' | 'paid' | 'void' | 'claimed' | 'to_refund' | 'refunded';
/** Statuts où la commission a été encaissée par la plateforme. */
export const COMMISSION_PAID: readonly CashCommissionStatus[] = [
  'paid',
  'claimed',
  'to_refund',
  'refunded',
];

export interface CashCommissionRecord {
  id: string;
  orderId: string;
  producerId: string;
  amountFcfa: number;
  status: CashCommissionStatus;
  dueBy: Date;
  paidAt: Date | null;
  paidVia: string | null;
  claimReason: string | null;
  claimedAt: Date | null;
  decidedBy: string | null;
  decisionNote: string | null;
  refundRef: string | null;
  refundedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
export type NewCashCommission = Pick<
  CashCommissionRecord,
  'orderId' | 'producerId' | 'amountFcfa' | 'status' | 'dueBy'
>;
export type CashCommissionPatch = Partial<
  Pick<
    CashCommissionRecord,
    | 'status'
    | 'paidAt'
    | 'paidVia'
    | 'claimReason'
    | 'claimedAt'
    | 'decidedBy'
    | 'decisionNote'
    | 'refundRef'
    | 'refundedAt'
  >
>;

export interface CommissionPaymentRecord {
  id: string;
  commissionId: string;
  provider: string;
  providerRef: string | null;
  status: PaymentStatus;
  amountFcfa: number;
  launchUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CashCommissionsRepo {
  /** Crée la commission si elle n'existe pas déjà pour ce producteur et cette commande. */
  create(c: NewCashCommission): Promise<CashCommissionRecord>;
  findById(id: string): Promise<CashCommissionRecord | null>;
  find(orderId: string, producerId: string): Promise<CashCommissionRecord | null>;
  listForOrder(orderId: string): Promise<CashCommissionRecord[]>;
  listForProducer(producerId: string): Promise<CashCommissionRecord[]>;
  /** Administration : les plus récentes d'abord, filtrées par statut si demandé. */
  listAll(status?: readonly CashCommissionStatus[]): Promise<CashCommissionRecord[]>;
  /**
   * Change le statut seulement s'il est encore dans l'un des statuts attendus (écriture
   * conditionnelle) : deux webhooks ou deux décisions simultanés n'appliquent l'effet qu'une fois.
   */
  transition(
    id: string,
    from: readonly CashCommissionStatus[],
    patch: CashCommissionPatch,
  ): Promise<CashCommissionRecord | null>;
  update(id: string, patch: CashCommissionPatch): Promise<CashCommissionRecord | null>;

  createPayment(
    p: Omit<CommissionPaymentRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<CommissionPaymentRecord>;
  findPayment(id: string): Promise<CommissionPaymentRecord | null>;
  findPaymentByRef(providerRef: string): Promise<CommissionPaymentRecord | null>;
  listPayments(commissionId: string): Promise<CommissionPaymentRecord[]>;
  updatePayment(
    id: string,
    patch: Partial<Pick<CommissionPaymentRecord, 'status' | 'providerRef' | 'launchUrl'>>,
  ): Promise<CommissionPaymentRecord | null>;
}

export class MemoryCashCommissionsRepo implements CashCommissionsRepo {
  rows: CashCommissionRecord[] = [];
  payments: CommissionPaymentRecord[] = [];
  async create(c: NewCashCommission) {
    const existing = await this.find(c.orderId, c.producerId);
    if (existing) return existing;
    const now = new Date();
    const row: CashCommissionRecord = {
      ...c,
      id: `cc${this.rows.length + 1}`,
      paidAt: null,
      paidVia: null,
      claimReason: null,
      claimedAt: null,
      decidedBy: null,
      decisionNote: null,
      refundRef: null,
      refundedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.rows.push(row);
    return row;
  }
  async findById(id: string) {
    return this.rows.find((r) => r.id === id) ?? null;
  }
  async find(orderId: string, producerId: string) {
    return this.rows.find((r) => r.orderId === orderId && r.producerId === producerId) ?? null;
  }
  async listForOrder(orderId: string) {
    return this.rows.filter((r) => r.orderId === orderId);
  }
  async listForProducer(producerId: string) {
    return this.rows
      .filter((r) => r.producerId === producerId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  async listAll(status?: readonly CashCommissionStatus[]) {
    return this.rows
      .filter((r) => !status || status.includes(r.status))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  async transition(id: string, from: readonly CashCommissionStatus[], patch: CashCommissionPatch) {
    const r = this.rows.find((x) => x.id === id);
    if (!r || !from.includes(r.status)) return null;
    Object.assign(r, patch, { updatedAt: new Date() });
    return r;
  }
  async update(id: string, patch: CashCommissionPatch) {
    const r = this.rows.find((x) => x.id === id);
    if (!r) return null;
    Object.assign(r, patch, { updatedAt: new Date() });
    return r;
  }
  async createPayment(p: Omit<CommissionPaymentRecord, 'id' | 'createdAt' | 'updatedAt'>) {
    const now = new Date();
    const row: CommissionPaymentRecord = {
      ...p,
      id: `ccp${this.payments.length + 1}`,
      createdAt: now,
      updatedAt: now,
    };
    this.payments.push(row);
    return row;
  }
  async findPayment(id: string) {
    return this.payments.find((p) => p.id === id) ?? null;
  }
  async findPaymentByRef(providerRef: string) {
    return this.payments.find((p) => p.providerRef === providerRef) ?? null;
  }
  async listPayments(commissionId: string) {
    return this.payments
      .filter((p) => p.commissionId === commissionId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  async updatePayment(
    id: string,
    patch: Partial<Pick<CommissionPaymentRecord, 'status' | 'providerRef' | 'launchUrl'>>,
  ) {
    const p = this.payments.find((x) => x.id === id);
    if (!p) return null;
    Object.assign(p, patch, { updatedAt: new Date() });
    return p;
  }
}
