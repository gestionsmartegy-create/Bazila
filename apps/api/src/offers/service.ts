import { DEFAULT_SETTINGS } from '@bazila/shared';
import type { CatalogRepo } from '../catalog/repo.js';
import type { Notifier } from '../notifications/repo.js';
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
    private readonly notify: Notifier = async () => {},
    private readonly nameOf: (userId: string) => Promise<string> = async () => 'Un utilisateur',
  ) {}

  /** US-NOTIF-001 · Prévient l'autre partie ; le lien ouvre le fil côté destinataire. */
  private async tell(o: OfferRecord, to: Party, from: string, title: string, body: string) {
    const [p, name] = await Promise.all([this.catalog.findById(o.productId), this.nameOf(from)]);
    const product = p?.name ?? 'votre produit';
    await this.notify({
      userId: to === 'buyer' ? o.buyerId : o.producerId,
      type: 'offer',
      title,
      body: body.replace('{name}', name).replace('{product}', product),
      link: to === 'buyer' ? `/offers/${o.id}` : `/producer/offers/${o.id}`,
    });
  }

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
    await this.tell(
      o,
      'producer',
      buyerId,
      'Nouvelle offre',
      `{name} propose ${pricePerKg} FCFA/kg pour ${qtyKg} kg de {product}.`,
    );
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
    await this.tell(
      o,
      party === 'buyer' ? 'producer' : 'buyer',
      actor,
      'Contre-offre',
      `{name} propose ${pricePerKg} FCFA/kg pour ${o.qtyKg} kg de {product}.`,
    );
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
    await this.tell(
      o,
      party === 'buyer' ? 'producer' : 'buyer',
      actor,
      'Offre acceptée',
      party === 'buyer'
        ? `{name} a accepté ${o.currentPricePerKg} FCFA/kg pour ${o.qtyKg} kg de {product}.`
        : `{name} a accepté votre offre : ${o.currentPricePerKg} FCFA/kg pour ${o.qtyKg} kg de {product}. Prix verrouillé 24 h dans votre panier.`,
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
    await this.tell(
      o,
      party === 'buyer' ? 'producer' : 'buyer',
      actor,
      party === 'buyer' ? 'Négociation annulée' : 'Offre refusée',
      party === 'buyer'
        ? `{name} a annulé sa négociation sur {product}.`
        : `{name} a refusé votre offre sur {product}.`,
    );
    return updated!;
  }
}
