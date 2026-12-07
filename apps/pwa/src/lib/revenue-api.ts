import type { ProductCategory } from '@bazila/shared';
import { api } from './api.js';
import { getAccessToken } from './session.js';

const auth = () => ({ Authorization: `Bearer ${getAccessToken() ?? ''}` });

export interface RevenueTx {
  id: string;
  orderId: string;
  reference: string;
  productName: string;
  category: ProductCategory;
  qtyKg: number;
  buyer: string;
  kiosk: boolean;
  netFcfa: number;
  grossFcfa: number;
  at: string;
}
export interface WithdrawalDto {
  id: string;
  amountFcfa: number;
  feeFcfa: number;
  destinationKind: string;
  destinationPhone: string;
  // API-WEB-007 : la demande est vérifiée par l'équipe avant l'envoi
  status: 'pending_review' | 'second_review' | 'pending' | 'done' | 'failed' | 'rejected';
  createdAt: string;
  settledAt: string | null;
}
export interface Revenue {
  year: number;
  yearTotalFcfa: number;
  yearChangePct: number | null;
  earnedTotalFcfa: number;
  balanceFcfa: number;
  pendingFcfa: number;
  monthFcfa: number;
  /** Espèces déjà encaissées en main propre (brut) ; seule la commission est débitée du solde. */
  cashCollectedFcfa: number;
  months: { month: number; netFcfa: number; count: number }[];
  last6: { year: number; month: number; netFcfa: number; count: number }[];
  recent: RevenueTx[];
  commissionPercent: number;
  withdrawals: WithdrawalDto[];
}
export interface WithdrawOptions {
  balanceFcfa: number;
  pendingFcfa: number;
  monthFcfa: number;
  maxFcfa: number;
  step: number;
  feeLabel: string;
  feeFcfa: number;
  kycApproved: boolean;
  capWithoutKycFcfa: number;
  destinations: { kind: string; phone?: string; masked?: string; available: boolean }[];
  hasPin: boolean;
}
export interface ReviewDto {
  id: string;
  rating: number;
  quality: number | null;
  quantity: number | null;
  freshness: number | null;
  comment: string | null;
  label: string;
  editableUntil: string;
  createdAt: string;
}

export const getRevenue = () => api<Revenue>('/v1/me/producer/revenue', { headers: auth() });
export const getTransactions = (q: { product?: string; buyer?: string; month?: number }) => {
  const p = new URLSearchParams();
  if (q.product) p.set('product', q.product);
  if (q.buyer) p.set('buyer', q.buyer);
  if (q.month) p.set('month', String(q.month));
  return api<{ items: RevenueTx[]; totalNetFcfa: number }>(
    `/v1/me/producer/revenue/transactions?${p.toString()}`,
    { headers: auth() },
  );
};
export const getWithdrawOptions = () =>
  api<WithdrawOptions>('/v1/me/producer/withdrawals/options', { headers: auth() });
export const withdraw = (body: { amountFcfa: number; pin: string }) =>
  api<{
    id: string;
    amountFcfa: number;
    status: string;
    destinationPhone: string;
    balanceFcfa: number;
  }>('/v1/me/producer/withdrawals', { json: body, headers: auth() });
export const getReview = (orderId: string) =>
  api<{ review: ReviewDto | null; canReview: boolean }>(`/v1/me/orders/${orderId}/review`, {
    headers: auth(),
  });
export const submitReview = (
  orderId: string,
  body: {
    rating: number;
    quality?: number;
    quantity?: number;
    freshness?: number;
    comment?: string;
  },
) => api<ReviewDto>(`/v1/me/orders/${orderId}/review`, { json: body, headers: auth() });

export const MONTHS_SHORT = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
export const MONTHS_LONG = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
];
export const RATING_LABEL: Record<number, string> = {
  1: 'Décevant',
  2: 'Moyen',
  3: 'Bien',
  4: 'Très bien',
  5: 'Excellent',
};
