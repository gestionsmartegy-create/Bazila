import type { Permission, PlatformSettings, StaffRole } from '@bazila/shared';
import { api, downloadFile } from './api';

const A = '/v1/admin';

// ---------- Connexion (API-WEB-017) : email + mot de passe → code de l'application d'authentification

export type PasswordLoginResult =
  | { step: 'done'; accessToken: string; userId: string }
  | { step: 'totp'; challengeToken: string }
  | {
      step: 'totp_setup';
      challengeToken: string;
      secret: string;
      otpauthUrl: string;
      qrSvg: string;
    };

export const passwordLogin = (email: string, password: string) =>
  api<PasswordLoginResult>('/v1/auth/staff/password-login', {
    json: { email, password },
    token: null,
  });
export const verifyStaffCode = (challengeToken: string, code: string) =>
  api<{ accessToken: string; userId: string; recoveryCodes?: string[] }>('/v1/auth/staff/totp', {
    json: { challengeToken, code },
    token: null,
  });

/** Mot de passe oublié : lien de réinitialisation envoyé par email (réponse identique si inconnu). */
export const forgotStaffPassword = (email: string) =>
  api<{ ok: true }>('/v1/auth/staff/forgot-password', { json: { email }, token: null });

/** Lien d'activation : le collaborateur choisit son mot de passe (invitation ou oubli). */
export const setupStaffPassword = (token: string, password: string) =>
  api<{ email: string }>('/v1/auth/staff/setup-password', {
    json: { token, password },
    token: null,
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
  counts: Record<
    'kyc' | 'payouts' | 'disputes' | 'kiosks' | 'support' | 'security' | 'orders',
    number
  >;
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
  products: {
    id: string;
    name: string;
    category: string;
    pricePerKg: number;
    quantityKg: number;
    status: 'draft' | 'active' | 'paused' | 'archived';
    soldKg: number;
    soldFcfa: number;
  }[];
  activeProductsCount: number;
  sales: {
    orders: number;
    kg: number;
    grossFcfa: number;
    commissionFcfa: number;
    netFcfa: number;
    balanceFcfa: number;
    refundedFcfa: number;
    lastSaleAt: string | null;
  } | null;
  withdrawals: {
    id: string;
    amountFcfa: number;
    destinationKind: string;
    status: string;
    createdAt: string;
  }[];
  purchases: { orders: number; totalFcfa: number; lastAt: string | null };
  history: AuditDto[];
  viewerRole: 'super_admin' | 'admin' | 'support';
  /** Fiche confidentielle : présente seulement pour le Super Admin. */
  confidential: UserConfidential | null;
}
export interface UserConfidential {
  phone: string;
  email: string | null;
  department: string | null;
  surfaceHa: number | null;
  profileVisibility: 'all' | 'verified';
  locationSharing: 'region' | 'none';
  deletionRequestedAt: string | null;
  hasPin: boolean;
  addresses: {
    id: string;
    label: string;
    line: string;
    landmark: string | null;
    contactPhone: string | null;
    isDefault: boolean;
  }[];
  payoutDestinations: { kind: string; phone: string; count: number; lastAt: string }[];
  recentOrders: {
    id: string;
    reference: string;
    side: 'achat' | 'vente';
    totalFcfa: number;
    status: string;
    createdAt: string;
  }[];
  disputes: {
    id: string;
    reference: string;
    type: string;
    status: string;
    refundFcfa: number;
    createdAt: string;
  }[];
  kycDocuments: { id: string; type: string; url: string; createdAt: string }[];
  kiosk: { id: string; name: string; address: string } | null;
}
export const getUser = (id: string) => api<UserDetail>(`${A}/users/${id}`);
export const suspendUser = (id: string, reason?: string) =>
  api<UserSummary>(`${A}/users/${id}/suspend`, { json: reason ? { reason } : {} });
export const reactivateUser = (id: string) =>
  api<UserSummary>(`${A}/users/${id}/reactivate`, { json: {} });
export const logoutAll = (id: string) =>
  api<UserSummary>(`${A}/users/${id}/logout-all`, { json: {} });
/** Demande reçue hors de l'application (site, téléphone), après vérification d'identité. */
export const requestUserDeletion = (id: string, ticket?: string) =>
  api<UserSummary>(`${A}/users/${id}/request-deletion`, { json: ticket ? { ticket } : {} });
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
export const assignDispute = (id: string, userId?: string | null) =>
  api<DisputeDto>(`/v1/admin/disputes/${id}/assign`, {
    json: userId === undefined ? {} : { userId },
  });
export const getDisputeAssignees = () =>
  api<{ items: { id: string; name: string; role: StaffRole }[] }>('/v1/admin/disputes/assignees');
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

// ---------- Trésorerie : retraits (A07 / A08) et transactions (A05 / A06)

export type PayoutStatus =
  'pending_review' | 'second_review' | 'pending' | 'done' | 'failed' | 'rejected';
export interface Payout {
  id: string;
  reference: string;
  createdAt: string;
  beneficiary: { id: string; name: string; kycStatus: string };
  channel: string;
  destination: string;
  amountFcfa: number;
  status: PayoutStatus;
  checks: { balanceOk: boolean; newBeneficiary: boolean; highAmount: boolean; historyOk: boolean };
  control: string;
  dualApproval: boolean;
  firstApproval: { id: string; name: string; at: string | null } | null;
  approvedBy: string | null;
  approvedAt: string | null;
  rejectedReason: string | null;
  settledAt: string | null;
}
export interface PayoutList {
  items: Payout[];
  threshold: number;
  totals: {
    toReviewFcfa: number;
    toReviewCount: number;
    attention: number;
    secondReview: number;
    slaMinutes: number | null;
  };
}
export const getPayouts = (tab: 'a_traiter' | 'approuves' | 'historique') =>
  api<PayoutList>(`${A}/payouts?tab=${tab}`);
export const approvePayout = (id: string) =>
  api<Payout>(`${A}/payouts/${id}/approve`, { json: {} });
export const rejectPayout = (id: string, reason: string) =>
  api<Payout>(`${A}/payouts/${id}/reject`, { json: { reason } });

export type TxFlux = 'encaissement' | 'commission' | 'remboursement' | 'exception';
export type TxState = 'reussie' | 'a_verifier' | 'echec' | 'remboursee';
export interface Tx {
  id: string;
  reference: string;
  orderRef: string | null;
  flux: TxFlux;
  label: string;
  from: string;
  to: string;
  amountFcfa: number;
  channel: string;
  state: TxState;
  sentToControl: boolean;
  at: string;
  orderId: string | null;
}
export interface TxList {
  items: Tx[];
  total: number;
  kpis: { collectedTodayFcfa: number; commissionTodayFcfa: number; successRatePct: number | null };
  byFlux: Record<'tous' | TxFlux, { count: number; amountFcfa: number }>;
}
export const getTransactions = (p: {
  state: string;
  flux?: string;
  period: string;
  q?: string;
}) => {
  const qs = new URLSearchParams({ state: p.state, period: p.period });
  if (p.flux) qs.set('flux', p.flux);
  if (p.q) qs.set('q', p.q);
  return api<TxList>(`${A}/transactions?${qs}`);
};
export interface TxDetail extends Tx {
  proofs: { uniqueReference: boolean; amountMatches: boolean; providerRef: string | null };
  events: { at: string; label: string }[];
  /** Espèces : confirmations de l'acheteur (marchandise reçue) et des producteurs (argent reçu). */
  cash: {
    buyerConfirmedAt: string | null;
    producers: { id: string; name: string; confirmedAt: string | null }[];
    settled: boolean;
  } | null;
}
export const getTransaction = (id: string) =>
  api<TxDetail>(`${A}/transactions/${encodeURIComponent(id)}`);
export const sendTxToControl = (id: string) =>
  api<{ sentToControl: boolean }>(`${A}/transactions/${encodeURIComponent(id)}/review`, {
    json: {},
  });

export const downloadReceipt = (orderId: string) =>
  downloadFile(`${A}/orders/${orderId}/receipt.pdf`, 'recu.pdf');
export const sendReceipt = (orderId: string, b: { email?: string; note?: string }) =>
  api<{ sent: boolean; to: string }>(`${A}/orders/${orderId}/receipt/send`, { json: b });

// ---------- Réseau de kiosques (A10 / A11)

export type KioskStatus = 'a_valider' | 'en_audit' | 'actif' | 'sous_surveillance';
export interface KioskCheck {
  step: 'pre_dossier' | 'audit_terrain' | 'test_encaissement' | 'activation';
  label: string;
  state: 'ok' | 'manquant' | 'en_cours';
  note: string | null;
  at: string | null;
}
export interface NetworkKiosk {
  id: string;
  name: string;
  address: string;
  commune: string | null;
  region: string | null;
  phone: string | null;
  operator: { id: string; name: string } | null;
  status: KioskStatus;
  activatedAt: string | null;
  followUpUntil: string | null;
  surveillanceReason: string | null;
  checks: KioskCheck[];
  currentControl: string;
  ninea: string | null;
  canActivate: boolean;
  updatedAt: string;
}
export interface KioskPin {
  id: string;
  name: string;
  commune: string | null;
  region: string | null;
  status: KioskStatus;
  lat: number;
  lng: number;
}
export interface KioskList {
  items: NetworkKiosk[];
  /** Tous les kiosques géolocalisés (carte), quel que soit l'onglet. */
  map?: KioskPin[];
  counts: Record<KioskStatus, number>;
  coverage: { region: string; active: number; total: number }[];
  blockers: { kioskId: string; label: string; detail: string }[];
}
export const getKiosks = (tab?: KioskStatus, q?: string, region?: string) => {
  const qs = new URLSearchParams();
  if (tab) qs.set('tab', tab);
  if (q) qs.set('q', q);
  if (region) qs.set('region', region);
  return api<KioskList>(`${A}/kiosks?${qs}`);
};
export const createKiosk = (b: {
  name: string;
  address: string;
  region: string;
  commune?: string;
  operatorPhone?: string;
  ninea?: string;
}) => api<NetworkKiosk>(`${A}/kiosks`, { json: b });
export const setKioskNinea = (id: string, ninea: string) =>
  api<NetworkKiosk>(`${A}/kiosks/${id}/ninea`, { method: 'PATCH', json: { ninea } });

// ---------- Stocks du réseau

export type StockLevel = 'ok' | 'low' | 'critical' | 'out';
export type StockAlertKind = 'out' | 'below_min' | 'overdue' | 'sell_soon';
export interface StockLineDto {
  key: string;
  productName: string;
  category: string;
  stockKg: number;
  capacityKg: number;
  minKg: number;
  lastPricePerKg: number | null;
  level: StockLevel;
  harvestedAt: string | null;
  sellWithinDays: number | null;
  sellBy: string | null;
  freshness: 'fresh' | 'soon' | 'overdue' | null;
  daysLeft: number | null;
  alerts: { kind: StockAlertKind; message: string }[];
  updatedAt: string;
}
export interface NetworkStock {
  summary: {
    kiosks: number;
    totalKg: number;
    out: number;
    belowMin: number;
    overdue: number;
    sellSoon: number;
  };
  alerts: {
    kioskId: string;
    kioskName: string;
    region: string | null;
    key: string;
    productName: string;
    stockKg: number;
    minKg: number;
    kind: StockAlertKind;
    message: string;
  }[];
  products: {
    key: string;
    productName: string;
    category: string;
    totalKg: number;
    kiosks: number;
  }[];
  kiosks: {
    id: string;
    name: string;
    region: string | null;
    commune: string | null;
    status: KioskStatus;
    totalKg: number;
    alertCount: number;
    lines: StockLineDto[];
  }[];
  options: { id: string; name: string; region: string | null }[];
}
export const getStocks = (f: { kioskId?: string; region?: string; q?: string }) => {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) qs.set(k, v);
  return api<NetworkStock>(`${A}/stocks?${qs}`);
};
export const setStockRules = (
  kioskId: string,
  key: string,
  b: { minKg?: number; sellWithinDays?: number | null },
) => api<StockLineDto>(`${A}/kiosks/${kioskId}/stock/${key}`, { method: 'PATCH', json: b });

// ---------- Promotions

export interface PromotionDto {
  id: string;
  name: string;
  category: string;
  quantityKg: number;
  harvestedAt: string | null;
  producer: { id: string; name: string; region: string | null };
  promo: {
    pricePerKg: number;
    regularPricePerKg: number;
    discountPct: number;
    until: string;
    note: string | null;
  } | null;
}
export const getPromotions = () => api<{ items: PromotionDto[] }>(`${A}/promotions`);
export const stopPromotion = (productId: string, reason: string) =>
  api<{ ok: true }>(`${A}/promotions/${productId}/stop`, { json: { reason } });
export const setKioskCheck = (id: string, step: string, state: string, note?: string) =>
  api<NetworkKiosk>(`${A}/kiosks/${id}/checks/${step}`, {
    json: note ? { state, note } : { state },
  });
export const activateKiosk = (id: string) =>
  api<NetworkKiosk>(`${A}/kiosks/${id}/activate`, { json: {} });
export const watchKiosk = (id: string, on: boolean, reason?: string) =>
  api<NetworkKiosk>(`${A}/kiosks/${id}/surveillance`, { json: reason ? { on, reason } : { on } });

// ---------- Support (A12)

export interface TicketDto {
  id: string;
  reference: string;
  user: { id: string; name: string; phone: string } | null;
  contactPhone: string | null;
  request: string;
  control: 'identite' | 'double_verification' | 'info';
  priority: 'haute' | 'moyenne' | 'normale';
  status: 'ouvert' | 'en_cours' | 'resolu';
  assignee: string | null;
  createdAt: string;
  firstResponseAt: string | null;
}
export interface RecoveryDto {
  id: string;
  user: { id: string; name: string };
  newPhone: string;
  reason: string;
  requestedBy: string;
  requestedById: string | null;
  status: string;
  createdAt: string;
}
export interface SupportData {
  tickets: TicketDto[];
  recoveries: RecoveryDto[];
  quality: { avgFirstResponseMinutes: number | null; within30Pct: number | null };
}
export const getSupport = () => api<SupportData>(`${A}/support`);
export const createTicket = (b: {
  phone: string;
  request: string;
  control: string;
  priority: string;
}) => api<TicketDto>(`${A}/support/tickets`, { json: b });
export const ticketAction = (id: string, action: 'take' | 'resolve') =>
  api<TicketDto>(`${A}/support/tickets/${id}/${action}`, { json: {} });
export const resetAccess = (userId: string, ticketId?: string) =>
  api<{ done: boolean }>(`${A}/support/users/${userId}/reset-access`, {
    json: { identityChecked: true, ...(ticketId ? { ticketId } : {}) },
  });
export const closeSessions = (userId: string, ticketId?: string) =>
  api<{ devices: number }>(`${A}/support/users/${userId}/close-sessions`, {
    json: ticketId ? { ticketId } : {},
  });
export const requestRecovery = (b: {
  userId: string;
  newPhone: string;
  reason: string;
  ticketId?: string;
}) => api<RecoveryDto>(`${A}/support/recoveries`, { json: b });
export const decideRecovery = (id: string, decision: 'approve' | 'reject') =>
  api<RecoveryDto>(`${A}/support/recoveries/${id}/${decision}`, { json: {} });

// ---------- Équipe interne (A13)

export interface TeamMember {
  id: string;
  name: string;
  phone: string;
  role: StaffRole;
  roleLabel: string;
  grants: string[];
  /** Permissions effectives : rôle, plus les ajouts, moins les retraits. */
  permissions: Permission[];
  protection: string;
  /** Accès à la console (API-WEB-017). */
  access: {
    email: string | null;
    totpEnabled: boolean;
    /** 2FA exigée à la connexion (toujours vraie pour un Super Admin). */
    totpRequired: boolean;
    recoveryCodesLeft: number;
  };
  lastActivityAt: string | null;
  lastReviewAt: string | null;
  reviewDue: boolean;
  suspended: boolean;
}
export const getTeam = () =>
  api<{
    members: TeamMember[];
    counts: Record<'super_admin' | 'admin' | 'support' | 'temporary', number>;
  }>(`${A}/team`);
/** Lien d'activation à transmettre au collaborateur (aussi envoyé par SMS). */
export interface SetupLink {
  setupUrl: string;
  expiresInHours: number;
  /** false si l'envoi de l'email a échoué : transmettre le lien autrement. */
  emailSent?: boolean | undefined;
}
export const inviteMember = (b: {
  phone: string;
  email: string;
  role: StaffRole;
  firstName?: string;
  lastName?: string;
  require2fa?: boolean;
}) => api<TeamMember & SetupLink>(`${A}/team/invite`, { json: b });
export const sendAccessLink = (id: string, b: { email?: string; reset2fa?: boolean }) =>
  api<TeamMember & SetupLink>(`${A}/team/${id}/access`, { json: b });
export const setMember2faRequired = (id: string, required: boolean) =>
  api<TeamMember>(`${A}/team/${id}/2fa-required`, { method: 'PUT', json: { required } });
export const resetMember2fa = (id: string) =>
  api<TeamMember>(`${A}/team/${id}/reset-2fa`, { json: {} });
export const setMemberRole = (id: string, role: StaffRole) =>
  api<TeamMember>(`${A}/team/${id}/role`, { json: { role } });
export const setMemberPermission = (id: string, permission: Permission, on: boolean) =>
  api<TeamMember>(`${A}/team/${id}/permissions`, { method: 'PUT', json: { permission, on } });
export const reviewMember = (id: string) => api<TeamMember>(`${A}/team/${id}/review`, { json: {} });
export const removeMember = (id: string) =>
  api<null>(`${A}/team/${id}`, { method: 'DELETE', json: {} });

// ---------- Sécurité (A14)

export interface SecurityOverview {
  kpis: {
    protectedPct: number | null;
    twoFactor: number;
    staff: number;
    recoveries: number;
    loginAlerts: number;
  };
  decisions: {
    kind: string;
    level: 'eleve' | 'moyen' | 'info';
    title: string;
    detail: string;
    at: string;
    id: string;
  }[];
  policies: { title: string; text: string; active: boolean }[];
}
export const getSecurity = () => api<SecurityOverview>(`${A}/security/overview`);
export interface AuditRow {
  id: string;
  at: string;
  action: string;
  actor: string;
  target: string | null;
  details: Record<string, unknown>;
}
export const getAudit = (page: number, action?: string) =>
  api<{ items: AuditRow[]; total: number; page: number; pageSize: number }>(
    `${A}/audit?page=${page}${action ? `&action=${encodeURIComponent(action)}` : ''}`,
  );

// ---------- Rapports (A15)

export type ReportType = 'operationnel' | 'paiements' | 'kiosques' | 'conformite';
export const getReports = () =>
  api<{ items: { type: ReportType; title: string; period: string; text: string }[] }>(
    `${A}/reports`,
  );
export const getReport = (type: ReportType) =>
  api<{
    title: string;
    period: string;
    text: string;
    summary: { label: string; value: string }[];
    columns: string[];
    rows: string[][];
  }>(`${A}/reports/${type}`);

// ---------- Commandes (A04)

export type OrderTab =
  | 'toutes'
  | 'a_payer'
  | 'en_cours'
  | 'en_retard'
  | 'terminees'
  | 'annulees'
  | 'litiges'
  | 'annulation_demandee'
  | 'a_rembourser';
export type OrderStatus =
  | 'pending_payment'
  | 'confirmed'
  | 'preparing'
  | 'in_transit'
  | 'ready_for_pickup'
  | 'delivered'
  | 'picked_up'
  | 'cancelled'
  | 'disputed';
export interface OrderPart {
  producerId: string;
  name: string;
  phone: string | null;
  status: OrderStatus;
  totalFcfa: number;
}
export interface AdminOrder {
  id: string;
  reference: string;
  status: OrderStatus;
  mode: 'delivery' | 'pickup';
  paymentMethod: string;
  totalFcfa: number;
  itemCount: number;
  buyer: { id: string; name: string };
  producers: OrderPart[];
  late: string | null;
  cancelRequested: boolean;
  refundStatus: 'none' | 'to_refund' | 'refunded';
  createdAt: string;
  confirmedAt: string | null;
}
export interface OrderList {
  items: AdminOrder[];
  total: number;
  counts: Record<OrderTab, number>;
  kpis: { ordersToday: number; revenueTodayFcfa: number; inProgress: number; late: number };
}
export interface AdminOrderDetail extends Omit<
  AdminOrder,
  'buyer' | 'itemCount' | 'cancelRequested' | 'refundStatus'
> {
  cancelRequest: { at: string; reason: string | null } | null;
  refund: { status: 'none' | 'to_refund' | 'refunded'; at: string | null; ref: string | null };
  subtotalFcfa: number;
  deliveryFeeFcfa: number;
  /** Zone de livraison retenue (ex. « Banlieue ») ; absent sur une API antérieure. */
  deliveryZone?: string | null;
  /** Plus de 20 kg : frais à convenir avec le producteur, hors total. */
  deliveryFeeToAgree?: boolean;
  commissionFcfa: number;
  buyer: { id: string; name: string; phone: string | null };
  address: { line: string; landmark: string | null; contactPhone: string | null } | null;
  kiosk: { name: string; address: string } | null;
  agent: { name: string; phone: string | null } | null;
  etaLabel: string | null;
  items: {
    id: string;
    producerId: string;
    productName: string;
    qtyKg: number;
    unitPricePerKg: number;
    lineTotalFcfa: number;
    status: OrderStatus;
  }[];
  payments: {
    id: string;
    provider: string;
    status: string;
    amountFcfa: number;
    providerRef: string | null;
    at: string;
  }[];
  events: { status: OrderStatus; note: string | null; at: string }[];
  deliveredAt: string | null;
  cancelledAt: string | null;
  /** Annulée avant paiement alors qu'un paiement a abouti : à réactiver. */
  paidAfterCancel: boolean;
}
export const reactivateOrder = (id: string) =>
  api<{ id: string; status: OrderStatus }>(`${A}/orders/${encodeURIComponent(id)}/reactivate`, {
    json: {},
  });
export const decideCancel = (id: string, approve: boolean, note?: string) =>
  api<{ id: string; status: OrderStatus }>(
    `${A}/orders/${encodeURIComponent(id)}/cancel-decision`,
    {
      json: { approve, ...(note ? { note } : {}) },
    },
  );
export const markRefunded = (id: string, ref: string) =>
  api<{ id: string }>(`${A}/orders/${encodeURIComponent(id)}/refunded`, { json: { ref } });
export const getOrders = (p: { tab: OrderTab; period: string; mode?: string; q?: string }) => {
  const qs = new URLSearchParams({ tab: p.tab, period: p.period });
  if (p.mode) qs.set('mode', p.mode);
  if (p.q) qs.set('q', p.q);
  return api<OrderList>(`${A}/orders?${qs}`);
};
export const getOrder = (id: string) =>
  api<AdminOrderDetail>(`${A}/orders/${encodeURIComponent(id)}`);
// ---------- Finance : soldes Wave / Orange Money, commission BAZILA, rapprochement, performance

export type FinanceChannel = 'wave' | 'orange_money' | 'cash';
export type FinancePeriod = '7j' | '30j' | '90j' | '12m';
export interface FinanceStatement {
  id: string;
  provider: FinanceChannel;
  label: string;
  balanceFcfa: number;
  asOf: string;
  note: string | null;
  by: string;
  at: string;
}
export interface Finance {
  period: FinancePeriod;
  asOf: string;
  commissionPercent: number;
  accounts: {
    channel: FinanceChannel;
    label: string;
    collectedFcfa: number;
    paidOutFcfa: number;
    refundedFcfa: number;
    expectedFcfa: number;
    statement: FinanceStatement | null;
    gapFcfa: number | null;
  }[];
  holdings: {
    heldFcfa: number;
    dueToProducersFcfa: number;
    commissionFcfa: number;
    deliveryFeesFcfa: number;
    paidNotDeliveredFcfa: number;
    paidCancelledFcfa: number;
    unexplainedFcfa: number;
    withdrawalsAwaitingFcfa: number;
    withdrawalsAwaiting: number;
  };
  commission: {
    orders: number;
    gmvFcfa: number;
    commissionFcfa: number;
    effectivePercent: number | null;
    deliveryFeesFcfa: number;
    byChannel: {
      channel: FinanceChannel;
      label: string;
      orders: number;
      gmvFcfa: number;
      commissionFcfa: number;
    }[];
    byCategory: { category: string; kg: number; gmvFcfa: number; commissionFcfa: number }[];
    topProducers: {
      id: string;
      name: string;
      orders: number;
      gmvFcfa: number;
      commissionFcfa: number;
    }[];
  };
  monthly: { month: string; gmvFcfa: number; commissionFcfa: number; orders: number }[];
  performance: {
    orders: number;
    averageBasketFcfa: number;
    gmvPreviousFcfa: number;
    growthPercent: number | null;
    paymentSuccessPercent: number | null;
    failedPayments: number;
    activeSellers: number;
    buyers: number;
    repeatBuyersPercent: number | null;
    averageDeliveryHours: number | null;
  };
  statements: FinanceStatement[];
}
export const getFinance = (period: FinancePeriod, refresh = false) =>
  api<Finance>(`${A}/finance?period=${period}${refresh ? '&refresh=1' : ''}`);
export const recordStatement = (b: {
  provider: FinanceChannel;
  balanceFcfa: number;
  asOf: string;
  note?: string;
}) => api<{ ok: true }>(`${A}/finance/statements`, { json: b });

// ---- Paiement à la livraison : commissions réglées par les producteurs
export type CashCommissionStatus = 'due' | 'paid' | 'void' | 'claimed' | 'to_refund' | 'refunded';
export type CashCommissionTab =
  'reclamations' | 'a_rembourser' | 'en_attente' | 'reglees' | 'toutes';
export interface AdminCashCommission {
  id: string;
  orderId: string;
  reference: string;
  orderStatus: OrderStatus | null;
  buyerConfirmedAt: string | null;
  producer: { id: string; name: string; phone: string | null };
  amountFcfa: number;
  status: CashCommissionStatus;
  dueBy: string;
  paidAt: string | null;
  paidVia: string | null;
  claimReason: string | null;
  claimedAt: string | null;
  decisionNote: string | null;
  refundRef: string | null;
  refundedAt: string | null;
  createdAt: string;
}
export const getCashCommissions = (tab: CashCommissionTab) =>
  api<{
    items: AdminCashCommission[];
    counts: Record<CashCommissionTab, number>;
    totals: { paidFcfa: number; toRefundFcfa: number };
  }>(`${A}/cash-commissions?tab=${tab}`);
export const decideCommissionClaim = (id: string, approve: boolean, note?: string) =>
  api<AdminCashCommission>(`${A}/cash-commissions/${encodeURIComponent(id)}/decision`, {
    json: { approve, ...(note ? { note } : {}) },
  });
export const markCommissionRefunded = (id: string, ref: string) =>
  api<AdminCashCommission>(`${A}/cash-commissions/${encodeURIComponent(id)}/refunded`, {
    json: { ref },
  });

// ---- Crédit commission prépayé des producteurs (non remboursable)
export type CreditEntryKind = 'topup' | 'debit' | 'refund' | 'adjustment';
export interface AdminCreditBalance {
  producerId: string;
  name: string;
  phone: string | null;
  balanceFcfa: number;
  lastAt: string;
}
export interface AdminCreditDetail {
  producer: { id: string; name: string; phone: string };
  balanceFcfa: number;
  entries: {
    id: string;
    kind: CreditEntryKind;
    amountFcfa: number;
    note: string | null;
    commissionId: string | null;
    by: string | null;
    createdAt: string;
  }[];
  topups: {
    id: string;
    amountFcfa: number;
    provider: string;
    providerRef: string | null;
    status: 'pending' | 'succeeded' | 'failed' | 'cancelled';
    createdAt: string;
  }[];
}
export const getCommissionCredits = () =>
  api<{ items: AdminCreditBalance[]; totalFcfa: number }>(`${A}/commission-credit`);
export const getCommissionCreditDetail = (producerId: string) =>
  api<AdminCreditDetail>(`${A}/commission-credit/${encodeURIComponent(producerId)}`);
export const adjustCommissionCredit = (producerId: string, amountFcfa: number, reason: string) =>
  api<{ balanceFcfa: number; entryId: string }>(
    `${A}/commission-credit/${encodeURIComponent(producerId)}/adjust`,
    { json: { amountFcfa, reason } },
  );
