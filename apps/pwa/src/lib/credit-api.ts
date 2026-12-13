import { api } from './api.js';
import { getAccessToken } from './session.js';

const auth = () => ({ Authorization: `Bearer ${getAccessToken() ?? ''}` });

export type CreditEntryKind = 'topup' | 'debit' | 'refund' | 'adjustment';

/** Crédit commission prépayé du producteur (non remboursable). */
export interface CommissionCredit {
  balanceFcfa: number;
  lowThresholdFcfa: number;
  commissionPercent: number;
  minTopupFcfa: number;
  maxTopupFcfa: number;
  /** Commandes payées à la livraison en attente de commission. */
  dueCount: number;
  entries: {
    id: string;
    kind: CreditEntryKind;
    amountFcfa: number;
    note: string | null;
    orderId: string | null;
    orderReference: string | null;
    createdAt: string;
  }[];
  pendingTopups: { id: string; amountFcfa: number; provider: string; createdAt: string }[];
}

export const getCommissionCredit = () =>
  api<CommissionCredit>('/v1/me/producer/commission-credit', { headers: auth() });

export const topupCommissionCredit = (amountFcfa: number, method: 'wave' | 'orange_money') =>
  api<{ topupId: string; launchUrl: string | null }>('/v1/me/producer/commission-credit/topup', {
    json: { amountFcfa, method },
    headers: auth(),
  });
