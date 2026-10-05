import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { reviews } from '../db/schema.js';
import type { ReviewInput, ReviewRecord, ReviewsRepo } from './repo.js';

export class DrizzleReviewsRepo implements ReviewsRepo {
  constructor(private readonly db: Db) {}
  async findByOrder(orderId: string): Promise<ReviewRecord | null> {
    const [r] = await this.db.select().from(reviews).where(eq(reviews.orderId, orderId)).limit(1);
    return r ?? null;
  }
  async upsert(r: ReviewInput) {
    const [row] = await this.db
      .insert(reviews)
      .values(r)
      .onConflictDoUpdate({
        target: reviews.orderId,
        set: {
          rating: r.rating,
          quality: r.quality,
          quantity: r.quantity,
          freshness: r.freshness,
          comment: r.comment,
          updatedAt: new Date(),
        },
      })
      .returning();
    return row!;
  }
  async listForProduct(productId: string) {
    return this.db.select().from(reviews).where(eq(reviews.productId, productId));
  }
  async listForProducer(producerId: string) {
    return this.db.select().from(reviews).where(eq(reviews.producerId, producerId));
  }
}
