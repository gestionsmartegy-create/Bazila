export type WithdrawalStatus = 'pending' | 'done' | 'failed';
export interface WithdrawalRecord {
  id: string;
  userId: string;
  amountFcfa: number;
  feeFcfa: number;
  destinationKind: string;
  destinationPhone: string;
  status: WithdrawalStatus;
  providerRef: string | null;
  createdAt: Date;
  settledAt: Date | null;
}
export interface WithdrawalsRepo {
  list(userId: string): Promise<WithdrawalRecord[]>;
  create(w: Omit<WithdrawalRecord, 'id' | 'createdAt' | 'settledAt'>): Promise<WithdrawalRecord>;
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
  async create(w: Omit<WithdrawalRecord, 'id' | 'createdAt' | 'settledAt'>) {
    const row: WithdrawalRecord = {
      ...w,
      id: `wd${this.rows.length + 1}`,
      createdAt: new Date(),
      settledAt: null,
    };
    this.rows.push(row);
    return row;
  }
  async settle(id: string, status: WithdrawalStatus, providerRef: string | null) {
    const w = this.rows.find((x) => x.id === id);
    if (!w) return null;
    w.status = status;
    w.providerRef = providerRef;
    w.settledAt = new Date();
    return w;
  }
}
