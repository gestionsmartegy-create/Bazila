export interface ReviewRecord {
  id: string;
  orderId: string;
  buyerId: string;
  producerId: string;
  productId: string | null;
  rating: number;
  quality: number | null;
  quantity: number | null;
  freshness: number | null;
  comment: string | null;
  createdAt: Date;
  updatedAt: Date;
}
export type ReviewInput = Omit<ReviewRecord, 'id' | 'createdAt' | 'updatedAt'>;

export interface ReviewsRepo {
  findByOrder(orderId: string): Promise<ReviewRecord | null>;
  upsert(r: ReviewInput): Promise<ReviewRecord>;
  listForProduct(productId: string): Promise<ReviewRecord[]>;
  listForProducer(producerId: string): Promise<ReviewRecord[]>;
}

export class MemoryReviewsRepo implements ReviewsRepo {
  rows: ReviewRecord[] = [];
  async findByOrder(orderId: string) {
    return this.rows.find((r) => r.orderId === orderId) ?? null;
  }
  async upsert(r: ReviewInput) {
    const existing = await this.findByOrder(r.orderId);
    if (existing) {
      Object.assign(existing, r, { updatedAt: new Date() });
      return existing;
    }
    const row: ReviewRecord = {
      ...r,
      id: `rv${this.rows.length + 1}`,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.rows.push(row);
    return row;
  }
  async listForProduct(productId: string) {
    return this.rows.filter((r) => r.productId === productId);
  }
  async listForProducer(producerId: string) {
    return this.rows.filter((r) => r.producerId === producerId);
  }
}
