import type { FulfilmentMode, OrderStatus, PaymentMethod, ProductCategory } from '@bazila/shared';
import { Check, Hourglass, Package, Store, Truck, X, type LucideIcon } from 'lucide-react';
import { api, ApiError, base } from './api.js';
import type { KioskDto } from './cart-api.js';
import { nativeDeviceToken } from './platform.js';
import { getAccessToken } from './session.js';

const auth = () => ({ Authorization: `Bearer ${getAccessToken() ?? ''}` });

export interface OrderItemDto {
  id: string;
  productId: string | null;
  producerId: string;
  productName: string;
  category: ProductCategory;
  qtyKg: number;
  unitPricePerKg: number;
  lineTotalFcfa: number;
  negotiated: boolean;
}
export interface OrderDto {
  id: string;
  reference: string;
  status: OrderStatus;
  mode: FulfilmentMode;
  paymentMethod: PaymentMethod;
  subtotalFcfa: number;
  deliveryFeeFcfa: number;
  /** Zone retenue (ex. « Banlieue ») ; absent sur une API antérieure. */
  deliveryZone?: string | null;
  /** Plus de 20 kg : frais de livraison à convenir, hors total. */
  deliveryFeeToAgree?: boolean;
  totalFcfa: number;
  itemCount: number;
  etaLabel: string | null;
  active: boolean;
  items: OrderItemDto[];
  createdAt: string;
  confirmedAt: string | null;
  deliveredAt: string | null;
  /** Heure annoncée par le producteur à laquelle la commande sera prête. */
  readyBy?: string | null;
  /** Acheteur seulement : code à donner au livreur à la remise (livraison à domicile). */
  deliveryCode?: string | null;
  /** Demande d'annulation envoyée à l'équipe (commande payée en ligne). */
  cancelRequest?: { at: string; reason: string | null } | null;
  refund?: { status: 'to_refund' | 'refunded'; at: string | null; ref: string | null } | null;
  /** Double confirmation du paiement en espèces ; null hors paiement à la livraison. */
  cash: CashConfirmation | null;
}
export interface CashConfirmation {
  buyerConfirmedAt: string | null;
  /** `validated` : le producteur a validé la commande en réglant sa commission. */
  producers: { id: string; confirmedAt: string | null; validated?: boolean }[];
  settled: boolean;
}
/** Commission d'une commande payée à la livraison, réglée par le producteur pour la valider. */
export interface CashCommissionDto {
  id: string;
  amountFcfa: number;
  status: 'due' | 'paid' | 'void' | 'claimed' | 'to_refund' | 'refunded';
  dueBy: string;
  paidAt: string | null;
  /** `credit` : prélevée sur le crédit commission prépayé. */
  paidVia?: string | null;
  claimReason: string | null;
  decisionNote: string | null;
  refundRef: string | null;
}
export interface OrderDetail extends OrderDto {
  /** Payée en ligne : l'annulation passe par une demande à l'équipe. */
  paidOnline?: boolean;
  address: {
    line: string;
    landmark: string | null;
    lat: number | null;
    lng: number | null;
    contactPhone: string | null;
  } | null;
  kiosk: KioskDto | null;
  agent: { name: string; phone: string | null } | null;
  buyer: { id: string; name: string; phone: string | null };
  /** `status` : étape de la part de ce producteur (chacun avance la sienne). */
  producers: { id: string; name: string; phone: string | null; status?: OrderStatus }[];
  events: { status: OrderStatus; note: string | null; at: string }[];
  /** Vue producteur, paiement à la livraison : sa commission sur la commande. */
  commission?: CashCommissionDto | null;
  payment: {
    id: string;
    provider: string;
    status: 'pending' | 'succeeded' | 'failed' | 'cancelled';
    launchUrl: string | null;
    amountFcfa: number;
  } | null;
}
export type OrdersFilter = 'all' | 'active' | 'done' | 'cancelled';

export const checkout = (method: PaymentMethod) =>
  api<{ order: OrderDetail; launchUrl: string | null; paymentId: string | null }>(
    '/v1/me/orders/checkout',
    { json: { method }, headers: auth() },
  );
export const getOrders = (status: OrdersFilter = 'all') =>
  api<{ items: OrderDto[]; counts: Record<OrdersFilter, number> }>(
    `/v1/me/orders?status=${status}`,
    { headers: auth() },
  );
export const getOrder = (id: string) =>
  api<OrderDetail>(`/v1/me/orders/${id}`, { headers: auth() });
export const cancelOrder = (id: string) =>
  api<OrderDetail>(`/v1/me/orders/${id}/cancel`, { method: 'POST', headers: auth() });
export const requestCancel = (id: string, reason: string) =>
  api<OrderDetail>(`/v1/me/orders/${id}/cancel-request`, {
    method: 'POST',
    json: { reason },
    headers: auth(),
  });
/** Espèces : l'acheteur confirme avoir reçu sa commande et payé. */
export const confirmReceipt = (id: string) =>
  api<OrderDetail>(`/v1/me/orders/${id}/confirm-receipt`, { method: 'POST', headers: auth() });
export const payAgain = (id: string) =>
  api<{ paymentId: string; launchUrl: string | null }>(`/v1/me/orders/${id}/pay`, {
    method: 'POST',
    headers: auth(),
  });
export const getMockPayment = (paymentId: string) =>
  api<{
    id: string;
    amountFcfa: number;
    reference: string;
    status: string;
    orderId: string;
    method?: PaymentMethod;
    /** Paiement d'une commission par le producteur (et non d'une commande). */
    kind?: 'commission' | 'credit';
  }>(`/v1/payments/mock/${paymentId}`, { headers: auth() });
export const settleMockPayment = (
  paymentId: string,
  outcome: 'succeeded' | 'failed' | 'cancelled',
) =>
  api<{ orderId: string; status: OrderStatus; redirect: string }>(
    `/v1/payments/mock/${paymentId}/settle`,
    { json: { outcome }, headers: auth() },
  );
// Producteur
/** Paiement à la livraison : le producteur règle sa commission pour valider la commande. */
export const payCommission = (id: string, method: 'wave' | 'orange_money') =>
  api<{ paymentId: string; launchUrl: string | null }>(
    `/v1/me/producer/orders/${id}/commission/pay`,
    { json: { method }, headers: auth() },
  );
/** Paiement à la livraison : le producteur règle la commission avec son crédit prépayé. */
export const payCommissionWithCredit = (id: string) =>
  api<OrderDetail>(`/v1/me/producer/orders/${id}/commission/pay-credit`, {
    method: 'POST',
    headers: auth(),
  });
/** Livraison non effectuée : le producteur demande le remboursement de sa commission. */
export const claimCommission = (id: string, reason: string) =>
  api<OrderDetail>(`/v1/me/producer/orders/${id}/commission/claim`, {
    json: { reason },
    headers: auth(),
  });
/** Lien SMS de confirmation : résumé public de la commande (sans connexion). */
export interface PublicCashOrder {
  reference: string;
  status: OrderStatus;
  totalFcfa: number;
  items: { productName: string; qtyKg: number }[];
  buyerConfirmedAt: string | null;
  confirmable: boolean;
}
export const getPublicCashOrder = (token: string) =>
  api<PublicCashOrder>(`/v1/public/cash-confirm/${encodeURIComponent(token)}`);
export const confirmPublicCashOrder = (token: string) =>
  api<PublicCashOrder>(`/v1/public/cash-confirm/${encodeURIComponent(token)}`, {
    method: 'POST',
  });
export const getProducerOrders = () =>
  api<{ items: OrderDetail[] }>('/v1/me/producer/orders', { headers: auth() }).then((r) => r.items);
export const getProducerOrder = (id: string) =>
  api<OrderDetail>(`/v1/me/producer/orders/${id}`, { headers: auth() });
export const setProducerOrderStatus = (
  id: string,
  body: {
    status: 'preparing' | 'in_transit' | 'delivered';
    agentName?: string;
    agentPhone?: string;
    etaLabel?: string;
    /** Passage en préparation : temps annoncé avant que la commande soit prête. */
    prepMinutes?: number;
    /** Passage en « livrée » : code à 4 chiffres donné par l'acheteur au livreur. */
    deliveryCode?: string;
  },
) => api<OrderDetail>(`/v1/me/producer/orders/${id}/status`, { json: body, headers: auth() });
/** Espèces : le producteur confirme avoir reçu l'argent de sa part. */
export const confirmCash = (id: string) =>
  api<OrderDetail>(`/v1/me/producer/orders/${id}/confirm-cash`, {
    method: 'POST',
    headers: auth(),
  });

/** Statuts pour lesquels la confirmation espèces est possible. */
export const CASH_CONFIRMABLE: OrderStatus[] = ['in_transit', 'delivered', 'picked_up'];
/** Pas de reçu tant que la commande n'est pas payée/confirmée, ni pour une commande annulée. */
export const hasReceipt = (status: OrderStatus) =>
  status !== 'pending_payment' && status !== 'cancelled';

/**
 * Télécharge le reçu PDF. Le endpoint exige le jeton Bearer : on passe par fetch → blob →
 * URL objet → lien <a download> temporaire plutôt qu'un simple lien.
 */
export async function downloadReceipt(
  id: string,
  audience: 'buyer' | 'producer',
  reference: string,
): Promise<void> {
  const path =
    audience === 'buyer'
      ? `/v1/me/orders/${id}/receipt.pdf`
      : `/v1/me/producer/orders/${id}/receipt.pdf`;
  const device = nativeDeviceToken();
  const res = await fetch(`${base()}${path}`, {
    headers: { ...auth(), ...(device ? { 'X-Bazila-Device': device } : {}) },
    credentials: 'include',
  });
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
  const blob = await res.blob();
  const name =
    /filename="?([^";]+)"?/.exec(res.headers.get('content-disposition') ?? '')?.[1] ??
    `recu-${reference}.pdf`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

// Franchisé
export const getKioskOrders = () =>
  api<{
    kiosk: KioskDto | null;
    items: (OrderDetail & { readyAt: string | null; overdue: boolean })[];
  }>('/v1/me/franchise/orders', {
    headers: auth(),
  });
export const markOrderReady = (id: string) =>
  api<OrderDetail>(`/v1/me/franchise/orders/${id}/ready`, { method: 'POST', headers: auth() });
export const pickupByCode = (code: string) =>
  api<OrderDetail>('/v1/me/franchise/pickup', { json: { code }, headers: auth() });

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: 'En attente de paiement',
  confirmed: 'Confirmée',
  preparing: 'En préparation',
  in_transit: 'En livraison',
  ready_for_pickup: 'Disponible au kiosque',
  delivered: 'Livrée',
  picked_up: 'Récupérée',
  cancelled: 'Annulée',
  disputed: 'Litige',
};
export const STATUS_BADGE: Record<OrderStatus, string> = {
  pending_payment: 'bg-gold-soft text-ink',
  confirmed: 'bg-primary-soft text-primary-dark',
  preparing: 'bg-primary-soft text-primary-dark',
  in_transit: 'bg-info-soft text-info',
  ready_for_pickup: 'bg-gold-soft text-ink',
  delivered: 'bg-primary text-white',
  picked_up: 'bg-primary text-white',
  cancelled: 'bg-destructive-soft text-destructive',
  disputed: 'bg-destructive-soft text-destructive',
};
export const STATUS_ICON: Partial<Record<OrderStatus, LucideIcon>> = {
  in_transit: Truck,
  delivered: Check,
  picked_up: Check,
  cancelled: X,
  ready_for_pickup: Store,
  preparing: Package,
  confirmed: Check,
  pending_payment: Hourglass,
};
export const METHOD_LABEL: Record<PaymentMethod, string> = {
  wave: 'Wave',
  cash_on_delivery: 'Paiement à la livraison',
  orange_money: 'Orange Money',
  free_money: 'Free Money',
};

/** « Aujourd'hui », « Hier », « 20 déc. » */
export function relativeDate(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (d.toDateString() === now.toDateString()) return "Aujourd'hui";
  if (d.toDateString() === new Date(now.getTime() - 86_400_000).toDateString()) return 'Hier';
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}
export const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
/** Heure « prête vers » : l'heure seule aujourd'hui, sinon précédée du jour (« 20 déc. 09:00 »). */
export function readyLabel(iso: string, now = new Date()): string {
  const sameDay = new Date(iso).toDateString() === now.toDateString();
  return sameDay ? timeOf(iso) : `${relativeDate(iso, now)} ${timeOf(iso)}`;
}
