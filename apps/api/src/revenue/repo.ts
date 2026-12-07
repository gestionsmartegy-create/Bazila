/**
 * Cycle de vie d'un retrait (API-WEB-007) : la demande attend la validation de l'équipe
 * (`pending_review`), une seconde au-delà du seuil (`second_review`), puis part chez l'opérateur
 * (`pending` le temps de la confirmation) et finit `done` ou `failed` ; `rejected` si l'équipe refuse.
 */
export type WithdrawalStatus =
  'pending_review' | 'second_review' | 'pending' | 'done' | 'failed' | 'rejected';
/** Statuts qui ne réservent plus d'argent sur le solde du producteur. */
export const RELEASED: readonly WithdrawalStatus[] = ['failed', 'rejected'];

export interface WithdrawalRecord {
  id: string;
  userId: string;
  amountFcfa: number;
  feeFcfa: number;
  destinationKind: string;
  destinationPhone: string;
  status: WithdrawalStatus;
  providerRef: string | null;
  number: number | null;
  firstApprovedBy: string | null;
  firstApprovedAt: Date | null;
  approvedBy: string | null;
  approvedAt: Date | null;
  rejectedBy: string | null;
  rejectedReason: string | null;
  createdAt: Date;
  settledAt: Date | null;
}
export type NewWithdrawal = Pick<
  WithdrawalRecord,
  | 'userId'
  | 'amountFcfa'
  | 'feeFcfa'
  | 'destinationKind'
  | 'destinationPhone'
  | 'status'
  | 'providerRef'
>;
export type WithdrawalPatch = Partial<
  Pick<
    WithdrawalRecord,
    | 'status'
    | 'providerRef'
    | 'firstApprovedBy'
    | 'firstApprovedAt'
    | 'approvedBy'
    | 'approvedAt'
    | 'rejectedBy'
    | 'rejectedReason'
    | 'settledAt'
  >
>;
export interface WithdrawalsRepo {
  list(userId: string): Promise<WithdrawalRecord[]>;
  /** Administration : tous les retraits, les plus récents d'abord. */
  listAll(opts?: { unlimited?: boolean }): Promise<WithdrawalRecord[]>;
  findById(id: string): Promise<WithdrawalRecord | null>;
  create(w: NewWithdrawal): Promise<WithdrawalRecord>;
  update(id: string, patch: WithdrawalPatch): Promise<WithdrawalRecord | null>;
  /**
   * Change le statut seulement si le retrait est encore dans l'un des statuts attendus (une seule
   * écriture conditionnelle) : deux validations simultanées ne peuvent pas décaisser deux fois.
   * Renvoie null si un autre membre de l'équipe est passé avant.
   */
  transition(
    id: string,
    from: readonly WithdrawalStatus[],
    patch: WithdrawalPatch,
  ): Promise<WithdrawalRecord | null>;
  settle(
    id: string,
    status: WithdrawalStatus,
    providerRef: string | null,
  ): Promise<WithdrawalRecord | null>;
}
export class MemoryWithdrawalsRepo implements WithdrawalsRepo {
  rows: WithdrawalRecord[] = [];
  async list(userId: string) {
    return this.rows
      .filter((w) => w.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  async listAll() {
    return [...this.rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  async findById(id: string) {
    return this.rows.find((w) => w.id === id) ?? null;
  }
  async create(w: NewWithdrawal) {
    const row: WithdrawalRecord = {
      ...w,
      id: `wd${this.rows.length + 1}`,
      number: this.rows.length + 1,
      firstApprovedBy: null,
      firstApprovedAt: null,
      approvedBy: null,
      approvedAt: null,
      rejectedBy: null,
      rejectedReason: null,
      createdAt: new Date(),
      settledAt: null,
    };
    this.rows.push(row);
    return row;
  }
  async update(id: string, patch: WithdrawalPatch) {
    const w = this.rows.find((x) => x.id === id);
    if (!w) return null;
    Object.assign(w, patch);
    return w;
  }
  async transition(id: string, from: readonly WithdrawalStatus[], patch: WithdrawalPatch) {
    const w = this.rows.find((x) => x.id === id);
    if (!w || !from.includes(w.status)) return null;
    Object.assign(w, patch);
    return w;
  }
  async settle(id: string, status: WithdrawalStatus, providerRef: string | null) {
    return this.update(id, { status, providerRef, settledAt: new Date() });
  }
}
