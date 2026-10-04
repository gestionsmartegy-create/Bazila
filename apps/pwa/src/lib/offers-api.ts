import { api } from './api.js';
import type { ProductCard } from './catalog-api.js';
import { getAccessToken } from './session.js';

const auth = () => ({ Authorization: `Bearer ${getAccessToken() ?? ''}` });

export type OfferStatus = 'open' | 'countered' | 'accepted' | 'refused' | 'expired' | 'cancelled';
export type Party = 'buyer' | 'producer';
export interface OfferMessageDto {
  id: string;
  author: Party;
  kind: 'offer' | 'counter' | 'accept' | 'refuse' | 'cancel';
  pricePerKg: number | null;
  qtyKg: number | null;
  createdAt: string;
}
export interface OfferDto {
  id: string;
  status: OfferStatus;
  qtyKg: number;
  currentPricePerKg: number;
  currentBy: Party;
  listPricePerKg: number;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
  updatedAt: string;
  product: ProductCard;
  buyer: {
    id: string;
    name: string;
    initial: string;
    verified: boolean;
    purchases: number;
    rating: number | null;
    region: string | null;
  };
  producer: { id: string; name: string; initial: string; verified: boolean; certified: boolean };
  /** À qui le tour : 'buyer' | 'producer' | null si clôturée. */
  turn: Party | null;
  isNew?: boolean;
}
export interface OfferDetail extends OfferDto {
  messages: OfferMessageDto[];
}

// Acheteur (US-ACH-011)
export const createOffer = (body: { productId: string; qtyKg: number; pricePerKg: number }) =>
  api<OfferDetail>('/v1/me/offers', { json: body, headers: auth() });
export const getMyOffers = () =>
  api<{ items: OfferDto[] }>('/v1/me/offers', { headers: auth() }).then((r) => r.items);
export const getMyOffer = (id: string) =>
  api<OfferDetail>(`/v1/me/offers/${id}`, { headers: auth() });
export const buyerCounter = (id: string, pricePerKg: number) =>
  api<OfferDetail>(`/v1/me/offers/${id}/counter`, { json: { pricePerKg }, headers: auth() });
export const buyerAccept = (id: string) =>
  api<OfferDetail>(`/v1/me/offers/${id}/accept`, { method: 'POST', headers: auth() });
export const buyerCancel = (id: string) =>
  api<OfferDetail>(`/v1/me/offers/${id}/cancel`, { method: 'POST', headers: auth() });

// Producteur (US-PROD-007/008)
export const getProducerOffers = () =>
  api<{ open: OfferDto[]; closed: OfferDto[] }>('/v1/me/producer/offers', { headers: auth() });
export const getProducerOffer = (id: string) =>
  api<OfferDetail>(`/v1/me/producer/offers/${id}`, { headers: auth() });
export const producerCounter = (id: string, pricePerKg: number) =>
  api<OfferDetail>(`/v1/me/producer/offers/${id}/counter`, {
    json: { pricePerKg },
    headers: auth(),
  });
export const producerAccept = (id: string) =>
  api<OfferDetail>(`/v1/me/producer/offers/${id}/accept`, { method: 'POST', headers: auth() });
export const producerRefuse = (id: string) =>
  api<OfferDetail>(`/v1/me/producer/offers/${id}/refuse`, { method: 'POST', headers: auth() });

export const STATUS_LABEL: Record<OfferStatus, string> = {
  open: 'En attente',
  countered: 'Contre-offre',
  accepted: '✓ Acceptée',
  refused: '✗ Refusée',
  expired: 'Expirée',
  cancelled: 'Annulée',
};

/** « expire dans 1h 58min » */
export function expiresIn(iso: string, now = Date.now()): string | null {
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return null;
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return h ? `${h}h ${String(m).padStart(2, '0')}min` : `${m} min`;
}
