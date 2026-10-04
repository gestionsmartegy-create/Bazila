import { DEFAULT_SETTINGS } from '@bazila/shared';
import type { CatalogRepo } from '../catalog/repo.js';
import type { OfferRecord, OffersRepo, Party } from './repo.js';

export const OFFER_RULES = {
  expiryMs: DEFAULT_SETTINGS.offerExpiryMinutes * 60_000,
  lockMs: 24 * 60 * 60_000,
  minKg: DEFAULT_SETTINGS.negotiationMinKg,
  priceStep: 5,
} as const;

export type OfferError =
  | 'product_unavailable'
  | 'below_min_qty'
  | 'exceeds_stock'
  | 'already_open'
  | 'not_found'
  | 'forbidden'
  | 'closed'
  | 'not_your_turn'
  | 'invalid_price';

export class OfferService {
  constructor(
    private readonly repo: OffersRepo,
    private readonly catalog: CatalogRepo,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Expiration paresseuse : une offre ouverte dont l'échéance est passée devient « expirée » à la lecture. */
  async refresh(o: OfferRecord): Promise<OfferRecord> {
    if ((o.status === 'open' || o.status === 'countered') && o.expiresAt <= this.now()) {
      return (await this.repo.update(o.id, { status: 'expired' })) ?? { ...o, status: 'expired' };
    }
    return o;
  }

  async create(
    buyerId: string,
    productId: string,
    qtyKg: number,
    pricePerKg: number,
  ): Promise<OfferRecord | OfferError> {
    const p = await this.catalog.findById(productId);
    if (!p || p.status !== 'active' || p.quantityKg <= 0) return 'product_unavailable';
    if (p.producerId === buyerId) return 'forbidden';
    if (qtyKg < OFFER_RULES.minKg) return 'below_min_qty';
    if (qtyKg > p.quantityKg) return 'exceeds_stock';
    if (pricePerKg <= 0 || pricePerKg % OFFER_RULES.priceStep !== 0) return 'invalid_price';
    const existing = await this.repo.findActiveForBuyer(productId, buyerId);
    if (existing && (await this.refresh(existing)).status !== 'expired') return 'already_open';
    const o = await this.repo.create({
      productId,
      buyerId,
      producerId: p.producerId,
      status: 'open',
      qtyKg,
      currentPricePerKg: pricePerKg,
      currentBy: 'buyer',
      listPricePerKg: p.pricePerKg,
      expiresAt: new Date(this.now().getTime() + OFFER_RULES.expiryMs),
    });
    await this.repo.addMessage({
      offerId: o.id,
      author: 'buyer',
      kind: 'offer',
      pricePerKg,
      qtyKg,
    });
    return o;
  }

  private async load(id: string, actor: string, party: Party): Promise<OfferRecord | OfferError> {
    const o = await this.repo.findById(id);
    if (!o) return 'not_found';
    if ((party === 'buyer' ? o.buyerId : o.producerId) !== actor) return 'forbidden';
    return this.refresh(o);
  }

  /** Contre-proposition : seule la partie qui n'a pas fait la dernière proposition peut répondre. */
  async counter(
    id: string,
    actor: string,
    party: Party,
    pricePerKg: number,
  ): Promise<OfferRecord | OfferError> {
    const o = await this.load(id, actor, party);
    if (typeof o === 'string') return o;
    if (o.status !== 'open' && o.status !== 'countered') return 'closed';
    if (o.currentBy === party) return 'not_your_turn';
    if (pricePerKg <= 0 || pricePerKg % OFFER_RULES.priceStep !== 0) return 'invalid_price';
    const updated = await this.repo.update(o.id, {
      status: party === 'producer' ? 'countered' : 'open',
      currentPricePerKg: pricePerKg,
      currentBy: party,
      expiresAt: new Date(this.now().getTime() + OFFER_RULES.expiryMs),
    });
    await this.repo.addMessage({
      offerId: o.id,
      author: party,
      kind: 'counter',
      pricePerKg,
      qtyKg: o.qtyKg,
    });
    return updated!;
  }

  /** Acceptation de la dernière proposition adverse : réserve le prix dans le panier de l'acheteur pour 24 h. */
  async accept(id: string, actor: string, party: Party): Promise<OfferRecord | OfferError> {
    const o = await this.load(id, actor, party);
    if (typeof o === 'string') return o;
    if (o.status !== 'open' && o.status !== 'countered') return 'closed';
    if (o.currentBy === party) return 'not_your_turn';
    const p = await this.catalog.findById(o.productId);
    if (!p || p.status !== 'active' || p.quantityKg < o.qtyKg) return 'product_unavailable';
    const until = new Date(this.now().getTime() + OFFER_RULES.lockMs);
    const updated = await this.repo.update(o.id, { status: 'accepted', acceptedAt: this.now() });
    await this.repo.addMessage({
      offerId: o.id,
      author: party,
      kind: 'accept',
      pricePerKg: o.currentPricePerKg,
      qtyKg: o.qtyKg,
    });
    await this.repo.lockNegotiatedPrice(
      o.buyerId,
      o.productId,
      o.qtyKg,
      o.currentPricePerKg,
      until,
      o.id,
    );
    return updated!;
  }

  async refuse(id: string, actor: string, party: Party): Promise<OfferRecord | OfferError> {
    const o = await this.load(id, actor, party);
    if (typeof o === 'string') return o;
    if (o.status !== 'open' && o.status !== 'countered') return 'closed';
    const updated = await this.repo.update(o.id, {
      status: party === 'buyer' ? 'cancelled' : 'refused',
    });
    await this.repo.addMessage({
      offerId: o.id,
      author: party,
      kind: party === 'buyer' ? 'cancel' : 'refuse',
      pricePerKg: null,
      qtyKg: null,
    });
    return updated!;
  }
}
