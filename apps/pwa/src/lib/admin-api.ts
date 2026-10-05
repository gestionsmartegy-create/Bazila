import type { PlatformSettings, ProductCategory } from '@bazila/shared';
import { api, base } from './api.js';
import { getAccessToken } from './session.js';

const auth = () => ({ Authorization: `Bearer ${getAccessToken() ?? ''}` });
const A = '/v1/admin';

export interface AdminUserSummary {
  id: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  phone: string;
  roles: string[];
  region: string | null;
  commune: string | null;
  kycStatus: 'none' | 'pending' | 'approved' | 'rejected';
  kycRejectionReason: string | null;
  kycSubmittedAt: string | null;
  isSuspended: boolean;
  isCertified: boolean;
  avatarUrl: string | null;
  memberSince: string;
}
export interface AdminDashboard {
  computedAt: string;
  gmvMonthFcfa: number;
  commissionMonthFcfa: number;
  transactionsChangePct: number | null;
  disputesResolvedMonth: number;
  counts: {
    producers: number;
    producersNewMonth: number;
    buyers: number;
    transactions: number;
    kiosks: number;
    disputes: number;
    pendingKyc: number;
    pendingFranchise: number;
  };
  pendingValidations: {
    kind: 'kyc' | 'franchise' | 'visit';
    id: string;
    user: AdminUserSummary | null;
    at: string;
    priority: boolean;
  }[];
}
export interface KycQueue {
  items: { user: AdminUserSummary; docTypes: string[]; submittedAt: string; priority: boolean }[];
  counts: { pending: number; approved: number; rejected: number };
}
export interface AuditDto {
  id: string;
  action: string;
  details: Record<string, unknown> | null;
  createdAt: string;
}
export interface KycDetail {
  user: AdminUserSummary;
  documents: {
    id: string;
    type: 'cni_front' | 'cni_back' | 'selfie' | 'farm';
    url: string;
    createdAt: string;
  }[];
  history: AuditDto[];
  reasons: { code: string; label: string }[];
}
export interface AdminUserDetail {
  user: AdminUserSummary & {
    email: string | null;
    language: string;
    bio: string | null;
    department: string | null;
  };
  devices: { id: string; deviceName: string | null; lastUsedAt: string }[];
  franchiseRequest: { id: string; status: string; createdAt: string } | null;
  kycDocCount: number;
  visitRequests: {
    id: string;
    slot: string;
    status: 'pending' | 'done' | 'cancelled';
    createdAt: string;
  }[];
  productsCount: number;
  offersCount: number;
  history: AuditDto[];
}
export interface FranchiseRequestDto {
  id: string;
  status: string;
  message: string | null;
  createdAt: string;
  decidedAt: string | null;
  user: AdminUserSummary;
}
export interface AdminMarketPrice {
  productName: string;
  searchName: string;
  category: ProductCategory;
  pricePerKg: number;
  trendPct: number;
  source: string;
  updatedAt: string;
}

export const getAdminDashboard = () => api<AdminDashboard>(`${A}/dashboard`, { headers: auth() });
export const getKycQueue = (status: 'pending' | 'approved' | 'rejected') =>
  api<KycQueue>(`${A}/kyc?status=${status}`, { headers: auth() });
export const getKycDetail = (userId: string) =>
  api<KycDetail>(`${A}/kyc/${userId}`, { headers: auth() });
export const approveKyc = (userId: string) =>
  api<AdminUserSummary>(`${A}/kyc/${userId}/approve`, { method: 'POST', headers: auth() });
export const rejectKyc = (userId: string, body: { reason: string; details?: string }) =>
  api<AdminUserSummary>(`${A}/kyc/${userId}/reject`, { json: body, headers: auth() });
export async function fetchAdminImage(url: string): Promise<string> {
  const res = await fetch(`${base()}${url}`, { headers: auth() });
  if (!res.ok) throw new Error(`image ${res.status}`);
  return URL.createObjectURL(await res.blob());
}
export const searchUsers = (q: string, role?: string) =>
  api<{ items: AdminUserSummary[]; total: number }>(
    `${A}/users?q=${encodeURIComponent(q)}${role ? `&role=${role}` : ''}`,
    { headers: auth() },
  );
export const getAdminUser = (id: string) =>
  api<AdminUserDetail>(`${A}/users/${id}`, { headers: auth() });
export const suspendUser = (id: string, reason?: string) =>
  api<AdminUserSummary>(`${A}/users/${id}/suspend`, {
    json: reason ? { reason } : {},
    headers: auth(),
  });
export const reactivateUser = (id: string) =>
  api<AdminUserSummary>(`${A}/users/${id}/reactivate`, { method: 'POST', headers: auth() });
export const logoutAllDevices = (id: string) =>
  api<AdminUserSummary>(`${A}/users/${id}/logout-all`, { method: 'POST', headers: auth() });
export const setUserRole = (id: string, role: string, action: 'add' | 'remove') =>
  api<AdminUserSummary>(`${A}/users/${id}/roles`, { json: { role, action }, headers: auth() });
export const certifyUser = (id: string, certified: boolean) =>
  api<AdminUserSummary>(`${A}/users/${id}/certify`, { json: { certified }, headers: auth() });
export const markVisitDone = (id: string) =>
  api<{ id: string; status: string }>(`${A}/visit-requests/${id}/done`, {
    method: 'POST',
    headers: auth(),
  });
export const getFranchiseRequests = (status: 'pending' | 'approved' | 'rejected' = 'pending') =>
  api<{ items: FranchiseRequestDto[] }>(`${A}/franchise-requests?status=${status}`, {
    headers: auth(),
  }).then((r) => r.items);
export const decideFranchise = (id: string, decision: 'approve' | 'reject') =>
  api<{ id: string; status: string }>(`${A}/franchise-requests/${id}/${decision}`, {
    method: 'POST',
    headers: auth(),
  });
export const getAdminSettings = () =>
  api<{ current: PlatformSettings; overrides: Partial<PlatformSettings> }>(`${A}/settings`, {
    headers: auth(),
  });
export const putAdminSettings = (patch: Partial<PlatformSettings>) =>
  api<{ current: PlatformSettings }>(`${A}/settings`, {
    method: 'PUT',
    json: patch,
    headers: auth(),
  });
export const getAdminMarketPrices = () =>
  api<{ items: AdminMarketPrice[] }>(`${A}/market-prices`, { headers: auth() }).then(
    (r) => r.items,
  );
export const putMarketPrice = (body: {
  productName: string;
  category: ProductCategory;
  pricePerKg: number;
  source?: string;
}) => api<AdminMarketPrice>(`${A}/market-prices`, { method: 'PUT', json: body, headers: auth() });

export const ROLE_LABEL: Record<string, string> = {
  producteur: 'Producteur',
  acheteur: 'Acheteur',
  franchise: 'Franchisé',
  admin: 'Admin',
  agent: 'Agent',
};
export const ROLE_ICON: Record<string, string> = {
  producteur: '👨🏾‍🌾',
  acheteur: '🛒',
  franchise: '🏪',
  admin: '🛡️',
  agent: '🧑🏾‍💼',
};
export const DOC_LABEL: Record<string, string> = {
  cni_front: 'CNI recto',
  cni_back: 'CNI verso',
  selfie: 'Selfie',
  farm: 'Exploitation',
};
export const ACTION_LABEL: Record<string, string> = {
  kyc_approved: 'KYC approuvé',
  kyc_rejected: 'KYC refusé',
  user_suspended: 'Compte suspendu',
  user_reactivated: 'Compte réactivé',
  user_logout_all: 'Déconnexion de tous les appareils',
  role_added: 'Rôle ajouté',
  role_removed: 'Rôle retiré',
  franchise_approved: 'Demande franchisé approuvée',
  franchise_rejected: 'Demande franchisé refusée',
  settings_updated: 'Paramètres modifiés',
  market_price_set: 'Prix du marché saisi',
  label_granted: 'Label BAZILA attribué',
  label_revoked: 'Label BAZILA retiré',
  visit_done: 'Visite d’agent validée',
};

/** « Il y a 12 min », « Hier 14:30 », « Avant-hier », date courte. */
export function relativeDay(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const diffMin = Math.round((now.getTime() - d.getTime()) / 60_000);
  if (diffMin < 60) return `Il y a ${Math.max(1, diffMin)} min`;
  if (diffMin < 24 * 60 && d.toDateString() === now.toDateString())
    return `Il y a ${Math.round(diffMin / 60)} h`;
  const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const days = Math.round(
    (new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000,
  );
  if (days === 1) return `Hier ${time}`;
  if (days === 2) return 'Avant-hier';
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

// ---- US-ADM-002 · Analyses
export interface Analytics {
  period: '7d' | '30d' | '1y';
  from: string;
  gmv: {
    totalFcfa: number;
    changePct: number | null;
    series: { label: string; gmvFcfa: number; orders: number }[];
  };
  indicators: Record<
    'activeProducers' | 'activeBuyers' | 'kiosks' | 'disputeRatePct',
    { value: number; changePct: number | null }
  >;
  orders: number;
  topRegions: { region: string; amountFcfa: number }[];
}
export const getAnalytics = (period: Analytics['period']) =>
  api<Analytics>(`${A}/analytics?period=${period}`, { headers: auth() });

// ---- US-ADM-004 · Litiges
export type DisputeStatus = 'open' | 'in_progress' | 'resolved';
export interface DisputeDto {
  id: string;
  reference: string;
  type: 'quality' | 'quantity' | 'payment' | 'other';
  typeLabel: string;
  description: string;
  status: DisputeStatus;
  resolution: 'refund_full' | 'refund_partial' | 'rejected' | null;
  refundFcfa: number;
  adminNote: string | null;
  urgent: boolean;
  order: {
    id: string;
    reference: string;
    totalFcfa: number;
    status: string;
    mode: string;
    product: string;
    itemCount: number;
  } | null;
  buyer: { id: string; name: string };
  producer: { id: string | null; name: string };
  createdAt: string;
  resolvedAt: string | null;
}
export const getDisputes = (status: DisputeStatus | 'all') =>
  api<{ items: DisputeDto[]; counts: Record<DisputeStatus, number> }>(
    `${A}/disputes?status=${status}`,
    { headers: auth() },
  );
export const mediateDispute = (id: string, note: string) =>
  api<DisputeDto>(`${A}/disputes/${id}/mediate`, { json: { note }, headers: auth() });
export const resolveDispute = (
  id: string,
  body: {
    resolution: 'refund_full' | 'refund_partial' | 'rejected';
    refundFcfa?: number;
    note?: string;
  },
) => api<DisputeDto>(`${A}/disputes/${id}/resolve`, { json: body, headers: auth() });
export const getMyDispute = (orderId: string) =>
  api<{ dispute: DisputeDto | null; canOpen: boolean }>(`/v1/me/orders/${orderId}/dispute`, {
    headers: auth(),
  });
export const openDispute = (
  orderId: string,
  body: { type: DisputeDto['type']; description: string },
) => api<DisputeDto>(`/v1/me/orders/${orderId}/dispute`, { json: body, headers: auth() });

/** Télécharge un CSV (séparateur « ; », compatible Excel FR). */
export function downloadCsv(filename: string, rows: (string | number)[][]) {
  const csv =
    '﻿' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
