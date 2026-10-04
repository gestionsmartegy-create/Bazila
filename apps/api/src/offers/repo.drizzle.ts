import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { cartItems, offerMessages, offers } from '../db/schema.js';
import type { MessageKind, OfferMessage, OfferRecord, OffersRepo } from './repo.js';

const toOffer = (r: typeof offers.$inferSelect): OfferRecord => ({ ...r });
const toMsg = (r: typeof offerMessages.$inferSelect): OfferMessage => ({
  ...r,
  kind: r.kind as MessageKind,
});

export class DrizzleOffersRepo implements OffersRepo {
  constructor(private readonly db: Db) {}
  async create(o: Omit<OfferRecord, 'id' | 'createdAt' | 'updatedAt' | 'acceptedAt'>) {
    const [row] = await this.db.insert(offers).values(o).returning();
    return toOffer(row!);
  }
  async findById(id: string) {
    const [row] = await this.db.select().from(offers).where(eq(offers.id, id)).limit(1);
    return row ? toOffer(row) : null;
  }
  async findActiveForBuyer(productId: string, buyerId: string) {
    const [row] = await this.db
      .select()
      .from(offers)
      .where(
        and(
          eq(offers.productId, productId),
          eq(offers.buyerId, buyerId),
          inArray(offers.status, ['open', 'countered']),
        ),
      )
      .limit(1);
    return row ? toOffer(row) : null;
  }
  async listForBuyer(buyerId: string) {
    return (
      await this.db
        .select()
        .from(offers)
        .where(eq(offers.buyerId, buyerId))
        .orderBy(desc(offers.updatedAt))
    ).map(toOffer);
  }
  async listForProducer(producerId: string) {
    return (
      await this.db
        .select()
        .from(offers)
        .where(eq(offers.producerId, producerId))
        .orderBy(desc(offers.updatedAt))
    ).map(toOffer);
  }
  async update(id: string, patch: Partial<OfferRecord>) {
    const [row] = await this.db
      .update(offers)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(offers.id, id))
      .returning();
    return row ? toOffer(row) : null;
  }
  async addMessage(m: Omit<OfferMessage, 'id' | 'createdAt'>) {
    const [row] = await this.db.insert(offerMessages).values(m).returning();
    return toMsg(row!);
  }
  async listMessages(offerId: string) {
    return (
      await this.db
        .select()
        .from(offerMessages)
        .where(eq(offerMessages.offerId, offerId))
        .orderBy(asc(offerMessages.createdAt))
    ).map(toMsg);
  }
  async lockNegotiatedPrice(
    buyerId: string,
    productId: string,
    qtyKg: number,
    pricePerKg: number,
    until: Date,
    offerId: string,
  ) {
    await this.db
      .insert(cartItems)
      .values({
        userId: buyerId,
        productId,
        qtyKg,
        negotiatedPricePerKg: pricePerKg,
        negotiatedUntil: until,
        offerId,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [cartItems.userId, cartItems.productId],
        set: {
          qtyKg,
          negotiatedPricePerKg: pricePerKg,
          negotiatedUntil: until,
          offerId,
          updatedAt: new Date(),
        },
      });
  }
}
