export interface PriceAlert {
  id: string;
  userId: string;
  searchName: string;
  productName: string;
  thresholdPricePerKg: number;
  active: boolean;
  lastNotifiedAt: Date | null;
  createdAt: Date;
}

export interface LabelProgress {
  userId: string;
  trainingModule: number;
  inspectionDone: boolean;
}

export interface MarketRepo {
  listAlerts(userId: string): Promise<PriceAlert[]>;
  createAlert(
    a: Omit<PriceAlert, 'id' | 'createdAt' | 'lastNotifiedAt' | 'active'>,
  ): Promise<PriceAlert>;
  updateAlert(
    id: string,
    userId: string,
    patch: Partial<Pick<PriceAlert, 'active' | 'thresholdPricePerKg' | 'lastNotifiedAt'>>,
  ): Promise<PriceAlert | null>;
  deleteAlert(id: string, userId: string): Promise<boolean>;
  getLabel(userId: string): Promise<LabelProgress>;
  setLabel(userId: string, patch: Partial<Omit<LabelProgress, 'userId'>>): Promise<LabelProgress>;
}

export class MemoryMarketRepo implements MarketRepo {
  alerts: PriceAlert[] = [];
  labels = new Map<string, LabelProgress>();
  async listAlerts(userId: string) {
    return this.alerts
      .filter((a) => a.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  async createAlert(a: Omit<PriceAlert, 'id' | 'createdAt' | 'lastNotifiedAt' | 'active'>) {
    const row: PriceAlert = {
      ...a,
      id: `al_${this.alerts.length + 1}`,
      active: true,
      lastNotifiedAt: null,
      createdAt: new Date(),
    };
    this.alerts.push(row);
    return row;
  }
  async updateAlert(id: string, userId: string, patch: Partial<PriceAlert>) {
    const a = this.alerts.find((x) => x.id === id && x.userId === userId);
    if (!a) return null;
    Object.assign(a, patch);
    return a;
  }
  async deleteAlert(id: string, userId: string) {
    const n = this.alerts.length;
    this.alerts = this.alerts.filter((x) => !(x.id === id && x.userId === userId));
    return this.alerts.length < n;
  }
  async getLabel(userId: string) {
    return this.labels.get(userId) ?? { userId, trainingModule: 0, inspectionDone: false };
  }
  async setLabel(userId: string, patch: Partial<Omit<LabelProgress, 'userId'>>) {
    const next = { ...(await this.getLabel(userId)), ...patch };
    this.labels.set(userId, next);
    return next;
  }
}
