import type { Permission, PlatformSettings, StaffRole } from '@bazila/shared';
import { api } from './api';

const A = '/v1/admin';

// ---------- Connexion (API-WEB-001) : téléphone → OTP → PIN

export const requestOtp = (phone: string) =>
  api<{ maskedPhone: string; expiresInSec: number; resendInSec: number; devCode?: string }>(
    '/v1/auth/otp/request',
    { json: { phone }, token: null },
  );
export const verifyOtp = (phone: string, code: string) =>
  api<{ onboardingToken: string; isNewUser: boolean }>('/v1/auth/otp/verify', {
    json: { phone, code },
    token: null,
  });
export const staffLogin = (onboardingToken: string, pin: string) =>
  api<{ accessToken: string; userId: string }>('/v1/auth/staff/login', {
    json: { pin },
    token: onboardingToken,
  });

// ---------- Équipe (API-WEB-002 / API-WEB-015)

export interface Me {
  userId: string;
  firstName: string | null;
  lastName: string | null;
  name: string;
  role: StaffRole;
  roleLabel: string;
  permissions: Permission[];
}
export const getMe = () => api<Me>(`${A}/me`);

export interface Inbox {
  counts: Record<'kyc' | 'payouts' | 'disputes' | 'kiosks' | 'support' | 'security', number>;
  alerts: { kind: string; label: string; to: string }[];
}
export const getInbox = () => api<Inbox>(`${A}/inbox`);

// ---------- Vue d'ensemble (A01)

export type Risk = 'faible' | 'moyen' | 'eleve';
export interface Overview {
  computedAt: string;
  kpis: {
    gmvMonthFcfa: number;
    gmvChangePct: number | null;
    activeProducers: number;
    producersNewMonth: number;
    deliveredOrders30d: number;
    casesToHandle: number;
    urgentCases: number;
  };
  series: { label: string; gmvFcfa: number }[];
  watch: { unusualPayments: number | null; highRiskKyc: number; kiosksUnderStock: number | null };
  latestKyc: { userId: string; name: string; profile: string; place: string | null; risk: Risk }[];
  activity: { at: string; label: string; detail: string | null }[];
}
export const getOverview = (refresh = false) =>
  api<Overview>(`${A}/overview${refresh ? '?refresh=1' : ''}`);

// ---------- Recherche (⌘K)

export interface SearchResult {
  users: { id: string; name: string; phone: string; roles: string[] }[];
  orders: { id: string; reference: string; totalFcfa: number; status: string }[];
  kyc: { userId: string; reference: string; name: string }[];
  disputes: { id: string; reference: string }[];
}
export const search = (q: string) => api<SearchResult>(`${A}/search?q=${encodeURIComponent(q)}`);

// ---------- Utilisateurs (A02)

export type UserState = 'actif' | 'a_verifier' | 'suspendu';
export interface UserRow {
  id: string;
  uid: string;
  name: string;
  phone: string;
  roles: string[];
  staffRole: string | null;
  zone: string | null;
  state: UserState;
  kycStatus: string;
  lastActivityAt: string;
  avatarUrl: string | null;
}
export interface UsersPage {
  items: UserRow[];
  total: number;
  page: number;
  pageSize: number;
  counts: {
    active: number;
    activeChangePct: number | null;
    newWeek: number;
    newToday: number;
    toReview: number;
  };
}
export const getUsersPage = (p: {
  q?: string;
  role?: string;
  state?: string;
  page: number;
  pageSize?: number;
}) => {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== '') qs.set(k, String(v));
  return api<UsersPage>(`${A}/users/page?${qs}`);
};

export interface UserSummary {
  id: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  phone: string;
  roles: string[];
  region: string | null;
  commune: string | null;
  kycStatus: string;
  kycRejectionReason: string | null;
  kycSubmittedAt: string | null;
  isSuspended: boolean;
  isCertified: boolean;
  avatarUrl: string | null;
  memberSince: string;
}
export interface AuditDto {
  id: string;
  adminId: string;
  action: string;
  targetUserId: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}
export interface UserDetail {
  user: UserSummary & { email: string | null; language: string };
  devices: { id: string; deviceName: string; lastUsedAt: string }[];
  franchiseRequest: {
    id: string;
    status: string;
    message: string | null;
    createdAt: string;
  } | null;
  kycDocCount: number;
  productsCount: number;
  offersCount: number;
  history: AuditDto[];
}
export const getUser = (id: string) => api<UserDetail>(`${A}/users/${id}`);
export const suspendUser = (id: string, reason?: string) =>
  api<UserSummary>(`${A}/users/${id}/suspend`, { json: reason ? { reason } : {} });
export const reactivateUser = (id: string) =>
  api<UserSummary>(`${A}/users/${id}/reactivate`, { json: {} });
export const logoutAll = (id: string) =>
  api<UserSummary>(`${A}/users/${id}/logout-all`, { json: {} });
export const setRole = (id: string, role: 'agent' | 'franchise', action: 'add' | 'remove') =>
  api<UserSummary>(`${A}/users/${id}/roles`, { json: { role, action } });
export const decideFranchise = (id: string, decision: 'approve' | 'reject') =>
  api<{ id: string; status: string }>(`${A}/franchise-requests/${id}/${decision}`, { json: {} });

// ---------- KYC (A03 / A04)

export type KycStatusWeb = 'a_verifier' | 'second_controle' | 'valide' | 'refuse' | 'a_completer';
export interface KycRow {
  userId: string;
  reference: string;
  name: string;
  place: string | null;
  profile: 'producteur' | 'acheteur' | 'franchise';
  submittedAt: string;
  docsReceived: number;
  docsExpected: number;
  risk: Risk;
  riskReasons: string[];
  status: KycStatusWeb;
}
export interface KycQueue {
  items: KycRow[];
  dualControl: boolean;
  counts: Record<
    'all' | 'producteur' | 'acheteur' | 'franchise' | 'highRisk' | 'validated',
    number
  >;
}
export const getKycQueue = (tab: string, profile?: string, q?: string) => {
  const qs = new URLSearchParams({ tab });
  if (profile) qs.set('profile', profile);
  if (q) qs.set('q', q);
  return api<KycQueue>(`${A}/kyc-queue?${qs}`);
};
export interface KycDetail {
  user: UserSummary;
  documents: { id: string; type: string; url: string; createdAt: string }[];
  history: AuditDto[];
  reasons: { code: string; label: string }[];
}
export const getKycDetail = (userId: string) => api<KycDetail>(`${A}/kyc/${userId}`);
export interface KycReview {
  reference: string;
  profile: string;
  risk: { level: Risk; reasons: string[] };
  expectedDocs: string[];
  dualControl: boolean;
  firstApproval: { adminId: string; name: string; at: string } | null;
}
export const getKycReview = (userId: string) => api<KycReview>(`${A}/kyc/${userId}/review`);
export const approveKyc = (userId: string) =>
  api<UserSummary & { secondReview?: true }>(`${A}/kyc/${userId}/approve`, { json: {} });
export const rejectKyc = (userId: string, reason: string, details?: string) =>
  api<UserSummary>(`${A}/kyc/${userId}/reject`, {
    json: details ? { reason, details } : { reason },
  });
export const requestKycInfo = (userId: string, document: string, message: string) =>
  api<{ status: string }>(`${A}/kyc/${userId}/request-info`, { json: { document, message } });

// ---------- Litiges (A09)

export interface DisputeDto {
  id: string;
  reference: string;
  type: string;
  typeLabel: string;
  description: string;
  status: 'open' | 'in_progress' | 'resolved';
  resolution: string | null;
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
  assignee: { id: string; name: string } | null;
  firstResponseAt: string | null;
  createdAt: string;
  resolvedAt: string | null;
}
export interface DisputeList {
  items: DisputeDto[];
  counts: { open: number; in_progress: number; resolved: number };
  stats: { resolvedToday: number; avgResolutionMinutes: number | null };
}
export const getDisputes = (status: 'open' | 'in_progress' | 'resolved' | 'all') =>
  api<DisputeList>(`/v1/admin/disputes?status=${status}`);
export const assignDispute = (id: string) =>
  api<DisputeDto>(`/v1/admin/disputes/${id}/assign`, { json: {} });
export const requestDisputeInfo = (
  id: string,
  to: 'buyer' | 'producer' | 'both',
  message: string,
) => api<DisputeDto>(`/v1/admin/disputes/${id}/request-info`, { json: { to, message } });
export const mediateDispute = (id: string, note: string) =>
  api<DisputeDto>(`/v1/admin/disputes/${id}/mediate`, { json: { note } });
export const resolveDispute = (
  id: string,
  resolution: 'refund_full' | 'refund_partial' | 'rejected',
  refundFcfa?: number,
  note?: string,
) =>
  api<DisputeDto>(`/v1/admin/disputes/${id}/resolve`, {
    json: {
      resolution,
      ...(refundFcfa !== undefined ? { refundFcfa } : {}),
      ...(note ? { note } : {}),
    },
  });

// ---------- Paramètres (A16)

export const getSettings = () =>
  api<{ current: PlatformSettings; overrides: Partial<PlatformSettings> }>(`${A}/settings`);
export const putSettings = (patch: Partial<PlatformSettings>) =>
  api<{ current: PlatformSettings }>(`${A}/settings`, { method: 'PUT', json: patch });
export interface SettingChange {
  key: string;
  oldValue: unknown;
  newValue: unknown;
  changedBy: string | null;
  changedAt: string;
}
export const getSettingsHistory = () =>
  api<{ items: SettingChange[] }>(`${A}/settings/history?limit=30`);
