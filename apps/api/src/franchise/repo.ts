import type { Kiosk } from '../cart/repo.js';

export interface VisitRequest {
  id: string;
  userId: string;
  slot: string;
  status: 'pending' | 'done' | 'cancelled';
  createdAt: Date;
  decidedAt: Date | null;
}

export interface FranchiseRepo {
  kioskOf(franchiseeId: string): Promise<Kiosk | null>;
  listVisitRequests(userId: string): Promise<VisitRequest[]>;
  listPendingVisitRequests(): Promise<VisitRequest[]>;
  createVisitRequest(userId: string, slot: string): Promise<VisitRequest>;
  setVisitStatus(id: string, status: VisitRequest['status']): Promise<VisitRequest | null>;
}

export class MemoryFranchiseRepo implements FranchiseRepo {
  visits: VisitRequest[] = [];
  constructor(private readonly kiosks: (Kiosk & { franchiseeId?: string | null })[] = []) {}
  async kioskOf(franchiseeId: string) {
    return this.kiosks.find((k) => k.franchiseeId === franchiseeId) ?? null;
  }
  async listVisitRequests(userId: string) {
    return this.visits
      .filter((v) => v.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  async listPendingVisitRequests() {
    return this.visits.filter((v) => v.status === 'pending');
  }
  async createVisitRequest(userId: string, slot: string) {
    const v: VisitRequest = {
      id: `v${this.visits.length + 1}`,
      userId,
      slot,
      status: 'pending',
      createdAt: new Date(),
      decidedAt: null,
    };
    this.visits.push(v);
    return v;
  }
  async setVisitStatus(id: string, status: VisitRequest['status']) {
    const v = this.visits.find((x) => x.id === id);
    if (!v) return null;
    v.status = status;
    v.decidedAt = new Date();
    return v;
  }
}
