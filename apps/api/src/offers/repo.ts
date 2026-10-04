export type OfferStatus = 'open' | 'countered' | 'accepted' | 'refused' | 'expired' | 'cancelled';
export type Party = 'buyer' | 'producer';
export type MessageKind = 'offer' | 'counter' | 'accept' | 'refuse' | 'cancel';

export interface OfferRecord {
  id: string;
  productId: string;
  buyerId: string;
  producerId: string;
  status: OfferStatus;
  qtyKg: number;
  currentPricePerKg: number;
  currentBy: Party;
  listPricePerKg: number;
  expiresAt: Date;
  acceptedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
export interface OfferMessage {
  id: string;
  offerId: string;
  author: Party;
  kind: MessageKind;
  pricePerKg: number | null;
  qtyKg: number | null;
  createdAt: Date;
}

export interface OffersRepo {
  create(
    o: Omit<OfferRecord, 'id' | 'createdAt' | 'updatedAt' | 'acceptedAt'>,
  ): Promise<OfferRecord>;
  findById(id: string): Promise<OfferRecord | null>;
  findActiveForBuyer(productId: string, buyerId: string): Promise<OfferRecord | null>;
  listForBuyer(buyerId: string): Promise<OfferRecord[]>;
  listForProducer(producerId: string): Promise<OfferRecord[]>;
  update(
    id: string,
    patch: Partial<
      Pick<
        OfferRecord,
        'status' | 'qtyKg' | 'currentPricePerKg' | 'currentBy' | 'expiresAt' | 'acceptedAt'
      >
    >,
  ): Promise<OfferRecord | null>;
  addMessage(m: Omit<OfferMessage, 'id' | 'createdAt'>): Promise<OfferMessage>;
  listMessages(offerId: string): Promise<OfferMessage[]>;
  /** Verrouille un prix négocié dans le panier de l'acheteur (ligne créée ou remplacée). */
  lockNegotiatedPrice(
    buyerId: string,
    productId: string,
    qtyKg: number,
    pricePerKg: number,
    until: Date,
    offerId: string,
  ): Promise<void>;
}

export class MemoryOffersRepo implements OffersRepo {
  offers: OfferRecord[] = [];
  messages: OfferMessage[] = [];
  locks: {
    buyerId: string;
    productId: string;
    qtyKg: number;
    pricePerKg: number;
    until: Date;
    offerId: string;
  }[] = [];
  async create(o: Omit<OfferRecord, 'id' | 'createdAt' | 'updatedAt' | 'acceptedAt'>) {
    const row: OfferRecord = {
      ...o,
      id: `o${this.offers.length + 1}`,
      acceptedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.offers.push(row);
    return row;
  }
  async findById(id: string) {
    return this.offers.find((o) => o.id === id) ?? null;
  }
  async findActiveForBuyer(productId: string, buyerId: string) {
    return (
      this.offers.find(
        (o) =>
          o.productId === productId &&
          o.buyerId === buyerId &&
          (o.status === 'open' || o.status === 'countered'),
      ) ?? null
    );
  }
  async listForBuyer(buyerId: string) {
    return this.offers
      .filter((o) => o.buyerId === buyerId)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }
  async listForProducer(producerId: string) {
    return this.offers
      .filter((o) => o.producerId === producerId)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }
  async update(id: string, patch: Partial<OfferRecord>) {
    const o = await this.findById(id);
    if (!o) return null;
    Object.assign(o, patch, { updatedAt: new Date() });
    return o;
  }
  async addMessage(m: Omit<OfferMessage, 'id' | 'createdAt'>) {
    const row: OfferMessage = { ...m, id: `m${this.messages.length + 1}`, createdAt: new Date() };
    this.messages.push(row);
    return row;
  }
  async listMessages(offerId: string) {
    return this.messages.filter((m) => m.offerId === offerId);
  }
  async lockNegotiatedPrice(
    buyerId: string,
    productId: string,
    qtyKg: number,
    pricePerKg: number,
    until: Date,
    offerId: string,
  ) {
    this.locks = this.locks.filter((l) => !(l.buyerId === buyerId && l.productId === productId));
    this.locks.push({ buyerId, productId, qtyKg, pricePerKg, until, offerId });
  }
}
