import {
  applyCommission,
  type OrderStatus,
  type PaymentMethod,
  type PlatformSettings,
} from '@bazila/shared';
import type { SettingsService } from '../admin/settings.js';
import { buildCart, type BuiltCart, type CartDeps } from '../cart/build.js';
import type { CartRepo } from '../cart/repo.js';
import type { Notifier } from '../notifications/repo.js';
import { isOnlineMethod, type PaymentProviders } from '../payments/provider.js';
import type { ProducerRepo } from '../producer/repo.js';
import type { SmsProvider } from '../sms/provider.js';
import type { UsersRepo } from '../users/repo.js';
import type {
  CashCommissionRecord,
  CashCommissionsRepo,
  CommissionPaymentRecord,
} from './commission-repo.js';
import { cashConfirmLink, checkDeliveryCode, deliveryCode } from './confirm-link.js';
import type { CommissionCreditRepo, CreditEntryRecord, CreditTopupRecord } from './credit-repo.js';
import type { NewOrderItem, OrderRecord, OrdersRepo, PaymentRecord } from './repo.js';

export type CheckoutError =
  | 'cart_empty'
  | 'cart_unavailable'
  | 'address_required'
  | 'address_incomplete'
  | 'delivery_not_served'
  | 'kiosk_required'
  | 'cod_delivery_only'
  | 'cod_over_cap'
  | 'method_unavailable'
  | 'not_found'
  | 'forbidden'
  | 'bad_transition'
  | 'already_paid'
  | 'paid_cancel_request'
  | 'already_requested'
  | 'cancel_pending'
  | 'not_cash'
  /** Paiement à la livraison : le producteur doit d'abord régler la commission de sa part. */
  | 'commission_due'
  | 'commission_not_due'
  /** Réclamation impossible : l'acheteur a confirmé avoir reçu la commande. */
  | 'buyer_confirmed'
  /** Livraison : le code donné par l'acheteur au livreur est requis, ou il est faux. */
  | 'delivery_code_required'
  | 'delivery_code_invalid'
  /** Crédit commission insuffisant pour régler la commission de cette commande. */
  | 'credit_insufficient';

/** Transitions autorisées par rôle (acheteur = annulation seulement). */
const TRANSITIONS: Record<string, OrderStatus[]> = {
  pending_payment: ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['in_transit', 'cancelled'],
  in_transit: ['delivered', 'ready_for_pickup'],
  ready_for_pickup: ['picked_up'],
  delivered: ['disputed'],
  picked_up: ['disputed'],
  cancelled: [],
  disputed: [],
};
export const canTransition = (from: OrderStatus, to: OrderStatus) =>
  (TRANSITIONS[from] ?? []).includes(to);
/** Étapes d'une part producteur, dans l'ordre. */
const PART_STEPS: OrderStatus[] = ['confirmed', 'preparing', 'in_transit', 'delivered'];
const PART_NEXT: Partial<Record<OrderStatus, OrderStatus>> = {
  confirmed: 'preparing',
  preparing: 'in_transit',
  in_transit: 'delivered',
};
/** Rang d'avancement (les étapes de fin de commande au-dessus de « en route »). */
const RANK: Partial<Record<OrderStatus, number>> = {
  pending_payment: 0,
  confirmed: 1,
  preparing: 2,
  in_transit: 3,
  ready_for_pickup: 4,
  delivered: 5,
  picked_up: 5,
};
/**
 * Étape de la commande déduite des parts : « livrée » quand toutes le sont, « en route » quand
 * toutes sont parties, « en préparation » dès qu'un producteur a commencé.
 */
export function orderStepFromParts(parts: OrderStatus[]): OrderStatus {
  const r = parts.map((p) => PART_STEPS.indexOf(p));
  if (r.every((x) => x === 3)) return 'delivered';
  if (r.every((x) => x >= 2)) return 'in_transit';
  if (r.some((x) => x >= 1)) return 'preparing';
  return 'confirmed';
}
const PART_TEXT: Partial<Record<OrderStatus, string>> = {
  preparing: 'sont en préparation',
  in_transit: 'sont en route',
  delivered: 'ont été livrés',
};

/** Heure lisible au Sénégal (UTC, sans changement d'heure) : « 14h30 ». */
export const hourOf = (d: Date) =>
  `${d.getUTCHours()}h${String(d.getUTCMinutes()).padStart(2, '0')}`;

/** Commande annulée avant d'avoir été confirmée (donc avant tout paiement reçu). */
export const paidAfterCancel = (o: OrderRecord) => o.status === 'cancelled' && !o.confirmedAt;

export const ACTIVE_STATUSES: OrderStatus[] = [
  'pending_payment',
  'confirmed',
  'preparing',
  'in_transit',
  'ready_for_pickup',
];

export interface OrderServiceDeps {
  orders: OrdersRepo;
  /** Paiement à la livraison : commission réglée par le producteur pour valider la commande. */
  commissions: CashCommissionsRepo;
  /** Crédit commission prépayé : la commission est prélevée dessus quand il suffit. */
  credit: CommissionCreditRepo;
  /** Signe les liens de confirmation envoyés par SMS à l'acheteur. */
  linkSecret: string;
  cart: CartRepo;
  cartDeps: CartDeps;
  producer: ProducerRepo;
  users: UsersRepo;
  settings: SettingsService | null;
  defaults: PlatformSettings;
  payments: PaymentProviders;
  notify: Notifier;
  sms: SmsProvider;
  pwaUrl: string;
  now?: () => Date;
  /** Appelé quand une commande est livrée / récupérée (entrées de stock kiosque, US-FRA-003). */
  onFulfilled?: (order: OrderRecord, items: import('./repo.js').OrderItemRecord[]) => Promise<void>;
}

const METHOD_LABEL: Record<PaymentMethod, string> = {
  wave: 'Wave',
  orange_money: 'Orange Money',
  free_money: 'Free Money',
  cash_on_delivery: 'à la livraison',
};

const STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: 'En attente de paiement',
  confirmed: 'Commande confirmée',
  preparing: 'En préparation',
  in_transit: 'En livraison',
  ready_for_pickup: 'Disponible au kiosque',
  delivered: 'Livrée',
  picked_up: 'Récupérée',
  cancelled: 'Annulée',
  disputed: 'Litige ouvert',
};

export class OrderService {
  private readonly now: () => Date;
  constructor(private readonly d: OrderServiceDeps) {
    this.now = d.now ?? (() => new Date());
  }
  private settings() {
    return this.d.settings ? this.d.settings.get() : Promise.resolve(this.d.defaults);
  }
  /** BZ-xxxx unique (4 chiffres, puis 5 si collisions répétées). */
  private async reference(): Promise<string> {
    for (let digits = 4; digits <= 7; digits++) {
      for (let i = 0; i < 5; i++) {
        const ref = `BZ-${Math.floor(Math.random() * 10 ** digits)
          .toString()
          .padStart(digits, '0')}`;
        if (!(await this.d.orders.findByReference(ref))) return ref;
      }
    }
    return `BZ-${Date.now()}`;
  }

  /** US-ACH-007/013 · Crée la commande depuis le panier ; Wave / Orange Money → session de paiement, espèces → confirmée. */
  async checkout(
    buyerId: string,
    method: PaymentMethod,
  ): Promise<{ order: OrderRecord; payment: PaymentRecord | null } | CheckoutError> {
    const cart: BuiltCart = await buildCart(this.d.cartDeps, buyerId);
    const lines = cart.lines.filter((l) => l.effectiveQtyKg > 0);
    if (!lines.length) return 'cart_empty';
    // Produits retirés ou en rupture : l'acheteur doit nettoyer son panier ; une quantité plafonnée est simplement ajustée.
    if (cart.unavailable.length) return 'cart_unavailable';
    if (cart.mode === 'delivery' && !cart.address) return 'address_required';
    // Zone de livraison : adresse à compléter (département) ou pas encore prise en charge
    if (cart.mode === 'delivery' && cart.delivery?.status === 'address_incomplete')
      return 'address_incomplete';
    if (cart.mode === 'delivery' && cart.delivery?.status === 'not_served')
      return 'delivery_not_served';
    if (cart.mode === 'pickup' && !cart.kiosk) return 'kiosk_required';
    const s = await this.settings();
    if (isOnlineMethod(method) && !this.d.payments[method]) return 'method_unavailable';
    if (method === 'cash_on_delivery') {
      if (cart.mode !== 'delivery') return 'cod_delivery_only';
      if (cart.summary.total > s.cashOnDeliveryCapFcfa) return 'cod_over_cap';
    }
    const items: NewOrderItem[] = lines.map((l) => ({
      productId: l.product.id,
      producerId: l.producerId,
      productName: l.product.name,
      category: l.product.category,
      qtyKg: l.effectiveQtyKg,
      unitPricePerKg: l.unitPricePerKg,
      lineTotalFcfa: l.lineTotal,
      commissionFcfa: applyCommission(l.lineTotal, s.producerCommissionPercent).commission,
      negotiated: l.negotiated,
    }));
    const a = cart.address;
    const order = await this.d.orders.create(
      {
        reference: await this.reference(),
        buyerId,
        status: 'pending_payment',
        mode: cart.mode,
        paymentMethod: method,
        addressLine: a?.line ?? null,
        addressLandmark: a?.landmark ?? null,
        addressLat: a?.lat !== null && a?.lat !== undefined ? Math.round(a.lat * 1e6) : null,
        addressLng: a?.lng !== null && a?.lng !== undefined ? Math.round(a.lng * 1e6) : null,
        contactPhone: a?.contactPhone ?? null,
        kioskId: cart.kiosk?.id ?? null,
        subtotalFcfa: cart.summary.subtotal,
        deliveryFeeFcfa: cart.summary.deliveryFee,
        deliveryZone: cart.delivery?.zoneName ?? null,
        deliveryFeeToAgree: cart.delivery?.status === 'over_weight',
        totalFcfa: cart.summary.total,
        commissionFcfa: items.reduce((n, i) => n + i.commissionFcfa, 0),
        itemCount: items.reduce((n, i) => n + i.qtyKg, 0),
        etaLabel: cart.mode === 'delivery' ? '24–48h' : 'Dès demain',
        agentName: null,
        agentPhone: null,
      },
      items,
    );
    await this.d.orders.addEvent({
      orderId: order.id,
      status: 'pending_payment',
      note: null,
      byUserId: buyerId,
    });
    if (method === 'cash_on_delivery') {
      const payment = await this.d.orders.createPayment({
        orderId: order.id,
        provider: 'cash',
        providerRef: null,
        status: 'pending',
        amountFcfa: order.totalFcfa,
        launchUrl: null,
      });
      const confirmed = await this.confirm(order, buyerId, 'Paiement à la livraison');
      return { order: confirmed, payment };
    }
    const payment = await this.startPayment(order);
    return { order, payment };
  }

  /** Nouvelle session de paiement (première ou nouvelle tentative après échec/abandon). */
  async startPayment(order: OrderRecord): Promise<PaymentRecord> {
    const pending = (await this.d.orders.listPayments(order.id)).find(
      (p) => p.status === 'pending' && p.launchUrl,
    );
    if (pending) return pending;
    const method = isOnlineMethod(order.paymentMethod) ? order.paymentMethod : 'wave';
    const provider = this.d.payments[method];
    if (!provider)
      throw Object.assign(new Error(`aucun encaisseur pour ${method}`), {
        statusCode: 400,
        code: 'method_unavailable',
      });
    const payment = await this.d.orders.createPayment({
      orderId: order.id,
      provider: provider.name,
      providerRef: null,
      status: 'pending',
      amountFcfa: order.totalFcfa,
      launchUrl: null,
    });
    const session = await provider.createCheckout({
      paymentId: payment.id,
      reference: order.reference,
      amountFcfa: order.totalFcfa,
      successUrl: `${this.d.pwaUrl}/orders/${order.id}/payment?result=success`,
      errorUrl: `${this.d.pwaUrl}/orders/${order.id}/payment?result=error`,
    });
    return (await this.d.orders.updatePayment(payment.id, {
      providerRef: session.providerRef,
      launchUrl: session.launchUrl,
    }))!;
  }

  /** Confirmation (paiement reçu ou espèces) : stock décrémenté, panier vidé, notifications, SMS. Idempotent. */
  private async confirm(
    order: OrderRecord,
    byUserId: string | null,
    note: string,
    opts: { reactivate?: boolean } = {},
  ): Promise<OrderRecord> {
    const reactivate = opts.reactivate === true && paidAfterCancel(order);
    if (order.status !== 'pending_payment' && !reactivate) return order;
    const items = await this.d.orders.listItems(order.id);
    for (const it of items) {
      if (!it.productId) continue;
      const p = await this.d.producer.findOwned(it.productId, it.producerId);
      if (p)
        await this.d.producer.update(p.id, it.producerId, {
          quantityKg: Math.max(0, p.quantityKg - it.qtyKg),
        });
    }
    // Réactivation : le panier a pu être rempli depuis l'annulation, on n'y touche pas.
    if (!reactivate) await this.d.cart.clearItems(order.buyerId);
    const updated = (await this.d.orders.update(order.id, {
      status: 'confirmed',
      confirmedAt: this.now(),
      ...(reactivate ? { cancelledAt: null } : {}),
    }))!;
    await this.d.orders.setItemsStatus(order.id, 'confirmed');
    await this.d.orders.addEvent({ orderId: order.id, status: 'confirmed', note, byUserId });
    const buyer = await this.d.users.findById(order.buyerId);
    const name = [buyer?.firstName, buyer?.lastName].filter(Boolean).join(' ') || 'Un acheteur';
    await this.d.notify({
      userId: order.buyerId,
      type: 'payment',
      title: 'Commande confirmée ✓',
      body: `Commande ${order.reference} · ${order.totalFcfa.toLocaleString('fr-FR')} FCFA (${order.paymentMethod === 'cash_on_delivery' ? 'paiement à la livraison' : 'payée'}). ${order.mode === 'delivery' ? 'Livraison sous 24–48h.' : 'Retrait au kiosque dès demain.'}`,
      link: `/orders/${order.id}`,
    });
    if (buyer)
      await this.d.sms.send(
        buyer.phone,
        `BAZILA : commande ${order.reference} confirmée (${order.totalFcfa.toLocaleString('fr-FR')} FCFA). Suivi dans l'app.`,
      );
    const producers = new Set(items.map((i) => i.producerId));
    const cash = order.paymentMethod === 'cash_on_delivery';
    const s = cash ? await this.settings() : null;
    for (const pid of producers) {
      const mine = items.filter((i) => i.producerId === pid);
      const commission = mine.reduce((n, i) => n + i.commissionFcfa, 0);
      if (s && commission > 0) {
        // Paiement à la livraison : la part n'est validée qu'une fois la commission réglée.
        const dueBy = new Date(this.now().getTime() + s.cashCommissionPayHours * 3_600_000);
        const c = await this.d.commissions.create({
          orderId: order.id,
          producerId: pid,
          amountFcfa: commission,
          status: 'due',
          dueBy,
        });
        const sold = mine.reduce((n, i) => n + i.lineTotalFcfa, 0);
        const what = mine.map((i) => `${i.qtyKg} kg de ${i.productName}`).join(', ');
        // Crédit commission suffisant : prélevée tout de suite, la commande est validée.
        if (c.status === 'due' && (await this.payFromCredit(c, updated, { quiet: true }))) {
          await this.d.notify({
            userId: pid,
            type: 'payment',
            title: 'Nouvelle commande 🛒',
            body: `${name} a commandé ${what} (${order.reference}), ${sold.toLocaleString('fr-FR')} FCFA payés à la livraison. Commission de ${commission.toLocaleString('fr-FR')} FCFA prélevée sur votre crédit : à préparer.`,
            link: `/producer/orders/${order.id}`,
          });
          continue;
        }
        const deadline = `${s.cashCommissionPayHours} h`;
        await this.d.notify({
          userId: pid,
          type: 'payment',
          title: 'Nouvelle commande à valider',
          body: `${name} a commandé ${what} (${order.reference}), ${sold.toLocaleString('fr-FR')} FCFA payés à la livraison. Payez ${commission.toLocaleString('fr-FR')} FCFA de commission dans les ${deadline} pour valider la commande, ou rechargez votre crédit commission.`,
          link: `/producer/orders/${order.id}`,
        });
        const p = await this.d.users.findById(pid);
        if (p)
          await this.d.sms.send(
            p.phone,
            `BAZILA : commande ${order.reference} de ${sold.toLocaleString('fr-FR')} FCFA (paiement à la livraison). Payez ${commission.toLocaleString('fr-FR')} FCFA de commission dans les ${deadline} pour la valider, ou rechargez votre crédit, dans l'app.`,
          );
        continue;
      }
      await this.d.notify({
        userId: pid,
        type: 'payment',
        title: 'Nouvelle commande 🛒',
        body: `${name} a commandé ${mine.map((i) => `${i.qtyKg} kg de ${i.productName}`).join(', ')} (${order.reference}). À préparer.`,
        link: `/producer/orders/${order.id}`,
      });
    }
    return updated;
  }

  /** Résultat d'un paiement (webhook ou simulateur). Idempotent : un paiement déjà traité ne change rien. */
  async settlePayment(
    payment: PaymentRecord,
    status: 'succeeded' | 'failed' | 'cancelled',
  ): Promise<OrderRecord | null> {
    if (payment.status !== 'pending') return this.d.orders.findById(payment.orderId);
    await this.d.orders.updatePayment(payment.id, { status });
    const order = await this.d.orders.findById(payment.orderId);
    if (!order) return null;
    if (status === 'succeeded') {
      // Le QR / la session reste payable un moment après une annulation : l'argent est encaissé,
      // la commande reprend (sinon le client paie pour rien).
      if (paidAfterCancel(order))
        return this.confirm(
          order,
          null,
          `Paiement ${METHOD_LABEL[order.paymentMethod]} reçu après annulation : commande réactivée`,
          { reactivate: true },
        );
      return this.confirm(order, null, `Paiement ${METHOD_LABEL[order.paymentMethod]} reçu`);
    }
    return order;
  }

  /**
   * Admin : réactive une commande annulée avant paiement alors qu'un paiement a bien abouti
   * (cas survenu avant la réactivation automatique).
   */
  async reactivatePaid(
    orderId: string,
    byUserId: string,
  ): Promise<OrderRecord | 'not_found' | 'bad_transition'> {
    const o = await this.d.orders.findById(orderId);
    if (!o) return 'not_found';
    const paid = (await this.d.orders.listPayments(o.id)).some((p) => p.status === 'succeeded');
    if (!paidAfterCancel(o) || !paid) return 'bad_transition';
    return this.confirm(
      o,
      byUserId,
      'Paiement reçu après annulation : commande réactivée par l’équipe',
      {
        reactivate: true,
      },
    );
  }

  async cancelByBuyer(orderId: string, buyerId: string): Promise<OrderRecord | CheckoutError> {
    const o = await this.d.orders.findById(orderId);
    if (!o) return 'not_found';
    if (o.buyerId !== buyerId) return 'forbidden';
    if (o.status !== 'pending_payment' && o.status !== 'confirmed') return 'bad_transition';
    // Payée en ligne : l'annulation passe par une demande à l'équipe, qui rembourse.
    if (o.status === 'confirmed' && (await this.paidOnline(o.id))) return 'paid_cancel_request';
    return this.transition(o, 'cancelled', buyerId, "Annulée par l'acheteur");
  }

  /** Un paiement en ligne (Wave, Orange Money…) a abouti pour cette commande. */
  async paidOnline(orderId: string): Promise<boolean> {
    return (await this.d.orders.listPayments(orderId)).some(
      (p) => p.status === 'succeeded' && p.provider !== 'cash',
    );
  }

  /** Commande payée en ligne : l'acheteur demande l'annulation (avant le départ de la commande). */
  async requestCancel(
    orderId: string,
    buyerId: string,
    reason: string,
  ): Promise<OrderRecord | CheckoutError> {
    const o = await this.d.orders.findById(orderId);
    if (!o) return 'not_found';
    if (o.buyerId !== buyerId) return 'forbidden';
    if (o.status !== 'confirmed' && o.status !== 'preparing') return 'bad_transition';
    if (!(await this.paidOnline(o.id))) return 'bad_transition';
    if (o.cancelRequestedAt) return 'already_requested';
    const items = await this.d.orders.listItems(o.id);
    // Aucun producteur n'a commencé : rien n'est perdu, l'annulation est immédiate.
    if (items.every((i) => i.status === 'confirmed'))
      return this.transition(o, 'cancelled', buyerId, `Annulée par l'acheteur : ${reason}`);
    const r = (await this.d.orders.update(o.id, {
      cancelRequestedAt: this.now(),
      cancelReason: reason,
    }))!;
    // En attendant la décision de l'équipe, personne ne prépare pour rien.
    for (const pid of new Set(items.map((i) => i.producerId))) {
      const started = items.find((i) => i.producerId === pid)!.status !== 'confirmed';
      await this.d.notify({
        userId: pid,
        type: 'payment',
        title: 'Annulation demandée',
        body: started
          ? `Le client demande l'annulation de ${o.reference}. L'équipe BAZILA décide rapidement : mettez la préparation en pause.`
          : `Le client demande l'annulation de ${o.reference} : ne commencez pas la préparation avant la décision de l'équipe BAZILA.`,
        link: `/producer/orders/${o.id}`,
      });
    }
    return r;
  }

  /** Équipe : accepte (annulation + remboursement à faire) ou refuse la demande d'annulation. */
  async decideCancel(
    orderId: string,
    staffId: string,
    approve: boolean,
    note: string | null,
  ): Promise<OrderRecord | CheckoutError> {
    const o = await this.d.orders.findById(orderId);
    if (!o) return 'not_found';
    if (!o.cancelRequestedAt) return 'bad_transition';
    if (approve)
      return this.transition(o, 'cancelled', staffId, note ?? 'Annulation acceptée par l’équipe');
    const r = (await this.d.orders.update(o.id, { cancelRequestedAt: null, cancelReason: null }))!;
    for (const pid of new Set((await this.d.orders.listItems(o.id)).map((i) => i.producerId)))
      await this.d.notify({
        userId: pid,
        type: 'payment',
        title: 'Commande maintenue',
        body: `L'annulation de ${o.reference} est refusée : vous pouvez préparer la commande.`,
        link: `/producer/orders/${o.id}`,
      });
    await this.d.notify({
      userId: o.buyerId,
      type: 'payment',
      title: `Commande ${o.reference}`,
      body: `Votre demande d'annulation n'a pas été acceptée${note ? ` : ${note}` : '.'} La commande suit son cours.`,
      link: `/orders/${o.id}`,
    });
    return r;
  }

  /** Équipe : le remboursement a été fait chez l'opérateur (référence de l'opération). */
  async markRefunded(
    orderId: string,
    ref: string,
  ): Promise<OrderRecord | 'not_found' | 'bad_transition'> {
    const o = await this.d.orders.findById(orderId);
    if (!o) return 'not_found';
    if (o.refundStatus !== 'to_refund') return 'bad_transition';
    const r = (await this.d.orders.update(o.id, {
      refundStatus: 'refunded',
      refundedAt: this.now(),
      refundRef: ref,
    }))!;
    const msg = `BAZILA : commande ${o.reference} remboursée (${o.totalFcfa.toLocaleString('fr-FR')} FCFA, réf. ${ref}).`;
    await this.d.notify({
      userId: o.buyerId,
      type: 'payment',
      title: 'Remboursement effectué',
      body: msg.replace('BAZILA : ', ''),
      link: `/orders/${o.id}`,
    });
    const buyer = await this.d.users.findById(o.buyerId);
    if (buyer) await this.d.sms.send(buyer.phone, msg);
    return r;
  }

  /** Changement d'état par le producteur, le kiosque ou l'admin, avec notification de l'acheteur. */
  async transition(
    o: OrderRecord,
    to: OrderStatus,
    byUserId: string | null,
    note: string | null,
    opts: { notifyBuyer?: boolean; syncParts?: boolean } = {},
  ): Promise<OrderRecord | CheckoutError> {
    if (!canTransition(o.status, to)) return 'bad_transition';
    const patch: Parameters<OrdersRepo['update']>[1] = { status: to };
    if (to === 'delivered' || to === 'picked_up') patch.deliveredAt = this.now();
    if (to === 'cancelled') {
      patch.cancelledAt = this.now();
      patch.cancelRequestedAt = null;
      // Payée en ligne : l'argent est à rendre au client.
      if (await this.paidOnline(o.id)) patch.refundStatus = 'to_refund';
    }
    if (to === 'cancelled' && o.status !== 'pending_payment') {
      // stock restitué
      for (const it of await this.d.orders.listItems(o.id)) {
        if (!it.productId) continue;
        const p = await this.d.producer.findOwned(it.productId, it.producerId);
        if (p)
          await this.d.producer.update(p.id, it.producerId, {
            quantityKg: p.quantityKg + it.qtyKg,
          });
      }
      for (const pay of await this.d.orders.listPayments(o.id))
        if (pay.status === 'pending')
          await this.d.orders.updatePayment(pay.id, { status: 'cancelled' });
      // Paiement à la livraison : rien n'est dû si la commission n'est pas réglée ; réglée, elle
      // est rendue au producteur puisque la vente n'aura pas lieu.
      const refunded = new Set<string>();
      const recredited = new Set<string>();
      for (const c of await this.d.commissions.listForOrder(o.id)) {
        if (c.status === 'due') {
          await this.d.commissions.transition(c.id, ['due'], { status: 'void' });
          continue;
        }
        const r = await this.d.commissions.transition(c.id, ['paid', 'claimed'], {
          status: 'to_refund',
        });
        if (!r) continue;
        // Prélevée sur le crédit : rendue sur le crédit, sans remboursement manuel.
        if (await this.recredit(r, o, 'Commande annulée')) recredited.add(c.producerId);
        else refunded.add(c.producerId);
      }
      // Les producteurs arrêtent la préparation.
      const its = await this.d.orders.listItems(o.id);
      for (const pid of new Set(its.map((i) => i.producerId)))
        await this.d.notify({
          userId: pid,
          type: 'payment',
          title: 'Commande annulée',
          body: `La commande ${o.reference} a été annulée : ne la préparez pas. Le stock vous est rendu.${refunded.has(pid) ? ' La commission payée vous sera remboursée.' : ''}${recredited.has(pid) ? ' La commission prélevée a été rendue sur votre crédit commission.' : ''}`,
          link: `/producer/orders/${o.id}`,
        });
    }
    const updated = (await this.d.orders.update(o.id, patch))!;
    // Les parts en retard suivent la commande (annulation, litige, kiosque, ou un seul producteur).
    const items = opts.syncParts === false ? [] : await this.d.orders.listItems(o.id);
    const behind =
      to === 'cancelled' || to === 'disputed'
        ? items
        : items.filter((i) => (RANK[i.status] ?? 99) < (RANK[to] ?? -1));
    if (behind.length)
      await this.d.orders.setItemsStatus(o.id, to, {
        onlyIds: behind.map((i) => i.id),
        ...(to === 'delivered' || to === 'picked_up' ? { fulfilledAt: this.now() } : {}),
      });
    await this.d.orders.addEvent({ orderId: o.id, status: to, note, byUserId });
    if ((to === 'delivered' || to === 'picked_up') && this.d.onFulfilled)
      await this.d.onFulfilled(updated, await this.d.orders.listItems(o.id));
    // Paiement à la livraison : l'acheteur reçoit par SMS un lien pour confirmer la réception.
    if (
      to === 'delivered' &&
      o.paymentMethod === 'cash_on_delivery' &&
      !o.buyerConfirmedAt &&
      byUserId !== o.buyerId
    )
      await this.smsConfirmLink(updated);
    if (byUserId !== o.buyerId && opts.notifyBuyer !== false) {
      const body: Partial<Record<OrderStatus, string>> = {
        preparing: o.readyBy
          ? `Votre commande ${o.reference} est en préparation chez le producteur, prête vers ${hourOf(o.readyBy)}.`
          : `Votre commande ${o.reference} est en préparation chez le producteur.`,
        in_transit:
          o.mode === 'delivery'
            ? `Votre commande ${o.reference} est en route (${o.etaLabel ?? '24–48h'}). Donnez le code ${deliveryCode(o.id, this.d.linkSecret)} au livreur à la remise.`
            : `Votre commande ${o.reference} est en route vers le kiosque.`,
        ready_for_pickup: `Votre commande ${o.reference} est disponible au kiosque. Montrez votre code ${o.reference} pour la retirer.`,
        delivered: `Votre commande ${o.reference} a été livrée. Merci ! Vous pouvez l'évaluer.`,
        picked_up: `Commande ${o.reference} récupérée au kiosque. Merci !`,
        cancelled:
          patch.refundStatus === 'to_refund'
            ? `Votre commande ${o.reference} a été annulée. Vous serez remboursé de ${o.totalFcfa.toLocaleString('fr-FR')} FCFA.`
            : `Votre commande ${o.reference} a été annulée.`,
      };
      if (body[to])
        await this.d.notify({
          userId: o.buyerId,
          type: to === 'ready_for_pickup' ? 'order_ready' : 'payment',
          title: STATUS_LABEL[to],
          body: body[to]!,
          link: `/orders/${o.id}`,
        });
      if (to === 'ready_for_pickup') {
        const buyer = await this.d.users.findById(o.buyerId);
        if (buyer)
          await this.d.sms.send(
            buyer.phone,
            `BAZILA : votre commande ${o.reference} est disponible au kiosque. Code de retrait : ${o.reference}.`,
          );
      }
    }
    return updated;
  }

  /**
   * Un producteur avance SA part (préparation → en route → livrée) sans toucher celles des
   * autres. L'étape de la commande suit : elle n'est « livrée » que quand toutes les parts le sont.
   */
  async advanceProducerPart(
    o: OrderRecord,
    producerId: string,
    to: OrderStatus,
    opts: { prepMinutes?: number; deliveryCode?: string } = {},
  ): Promise<OrderRecord | CheckoutError> {
    const items = await this.d.orders.listItems(o.id);
    const mine = items.filter((i) => i.producerId === producerId);
    if (!mine.length) return 'not_found';
    const current = mine[0]!.status;
    if (PART_NEXT[current] !== to) return 'bad_transition';
    // Paiement à la livraison : pas de préparation tant que la commission n'est pas réglée.
    if (o.paymentMethod === 'cash_on_delivery') {
      const c = await this.d.commissions.find(o.id, producerId);
      if (c && (c.status === 'due' || c.status === 'void')) return 'commission_due';
    }
    if (to === 'delivered' && o.mode !== 'delivery') return 'bad_transition';
    // Demande d'annulation en cours : on attend la décision de l'équipe.
    if (o.cancelRequestedAt) return 'cancel_pending';
    // Preuve de remise : le livreur a obtenu de l'acheteur le code de la commande.
    if (to === 'delivered') {
      if (!opts.deliveryCode) return 'delivery_code_required';
      if (!checkDeliveryCode(o.id, opts.deliveryCode, this.d.linkSecret))
        return 'delivery_code_invalid';
    }
    await this.d.orders.setItemsStatus(o.id, to, {
      producerId,
      ...(to === 'delivered' ? { fulfilledAt: this.now() } : {}),
    });
    // Temps de préparation annoncé : la commande est prête quand la part la plus lente l'est.
    if (to === 'preparing' && opts.prepMinutes) {
      const at = new Date(this.now().getTime() + opts.prepMinutes * 60_000);
      if (!o.readyBy || o.readyBy < at) o = (await this.d.orders.update(o.id, { readyBy: at }))!;
    }
    const producerIds = [...new Set(items.map((i) => i.producerId))];
    const multi = producerIds.length > 1;
    const parts = producerIds.map((pid) =>
      pid === producerId ? to : items.find((i) => i.producerId === pid)!.status,
    );
    const step = orderStepFromParts(parts);
    let order = o;
    if ((RANK[step] ?? 0) > (RANK[o.status] ?? 0)) {
      const note =
        step === 'in_transit' && o.mode === 'pickup'
          ? 'En route vers le kiosque'
          : step === 'delivered'
            ? 'Remise confirmée par le code de livraison'
            : null;
      // Plusieurs producteurs : l'acheteur est prévenu part par part, et à la livraison complète.
      const r = await this.transition(o, step, producerId, note, {
        notifyBuyer: !multi || step === 'delivered',
        syncParts: false,
      });
      if (typeof r === 'string') return r;
      order = r;
    }
    // La dernière livraison est annoncée par « Livrée » (commande complète), pas en double.
    if (multi && PART_TEXT[to] && order.status !== 'delivered') {
      const p = await this.d.users.findById(producerId);
      const who = [p?.firstName, p?.lastName].filter(Boolean).join(' ') || 'un producteur';
      const done = parts.filter(
        (x) => x === to || PART_STEPS.indexOf(x) > PART_STEPS.indexOf(to),
      ).length;
      await this.d.notify({
        userId: o.buyerId,
        type: 'payment',
        title: `Commande ${o.reference}`,
        body: `Les produits de ${who} ${PART_TEXT[to]} (${done}/${parts.length} producteurs).`,
        link: `/orders/${o.id}`,
      });
    }
    return order;
  }

  /**
   * Paiement en espèces : l'acheteur confirme avoir reçu et payé, chaque producteur confirme
   * avoir reçu l'argent. Le paiement espèces passe à « réussi » seulement quand tous ont confirmé.
   * Idempotent : une confirmation déjà enregistrée ne change rien.
   */
  async confirmCash(
    o: OrderRecord,
    by: { role: 'buyer' } | { role: 'producer'; producerId: string },
  ): Promise<OrderRecord | CheckoutError> {
    if (o.paymentMethod !== 'cash_on_delivery') return 'not_cash';
    const items = await this.d.orders.listItems(o.id);
    // Le producteur confirme dès que SA part est en route ou livrée, même si d'autres traînent
    const stepOf =
      by.role === 'producer' ? items.find((i) => i.producerId === by.producerId)?.status : o.status;
    if (!stepOf) return 'forbidden';
    if (!['in_transit', 'delivered', 'picked_up'].includes(stepOf)) return 'bad_transition';
    const producers = [...new Set(items.map((i) => i.producerId))];
    let order = o;
    const now = this.now();
    if (by.role === 'buyer') {
      if (o.buyerConfirmedAt) return o;
      if (o.status === 'in_transit') {
        const r = await this.transition(o, 'delivered', o.buyerId, "Reçue par l'acheteur");
        if (typeof r === 'string') return r;
        order = r;
      }
      order = (await this.d.orders.update(o.id, { buyerConfirmedAt: now }))!;
      await this.d.orders.addEvent({
        orderId: o.id,
        status: order.status,
        note: `Acheteur : marchandise reçue, ${o.totalFcfa.toLocaleString('fr-FR')} FCFA payés en espèces`,
        byUserId: o.buyerId,
      });
      for (const pid of producers)
        if (!order.cashConfirmations[pid])
          await this.d.notify({
            userId: pid,
            type: 'payment',
            title: 'Confirmez la réception des espèces',
            body: `L'acheteur a confirmé avoir payé la commande ${o.reference}. Confirmez que vous avez reçu l'argent.`,
            link: `/producer/orders/${o.id}`,
          });
    } else {
      if (!producers.includes(by.producerId)) return 'forbidden';
      if (o.cashConfirmations[by.producerId]) return o;
      order = (await this.d.orders.update(o.id, {
        cashConfirmations: { ...o.cashConfirmations, [by.producerId]: now.toISOString() },
      }))!;
      const mine = items
        .filter((i) => i.producerId === by.producerId)
        .reduce((n, i) => n + i.lineTotalFcfa, 0);
      await this.d.orders.addEvent({
        orderId: o.id,
        status: order.status,
        note: `Producteur : ${mine.toLocaleString('fr-FR')} FCFA reçus en espèces`,
        byUserId: by.producerId,
      });
      if (!order.buyerConfirmedAt)
        await this.d.notify({
          userId: o.buyerId,
          type: 'payment',
          title: 'Confirmez la réception de votre commande',
          body: `Le producteur a confirmé avoir reçu votre paiement pour ${o.reference}. Confirmez que vous avez bien reçu la marchandise.`,
          link: `/orders/${o.id}`,
        });
    }
    if (order.buyerConfirmedAt && producers.every((pid) => order.cashConfirmations[pid])) {
      for (const pay of await this.d.orders.listPayments(o.id))
        if (pay.provider === 'cash' && pay.status === 'pending')
          await this.d.orders.updatePayment(pay.id, { status: 'succeeded' });
      await this.d.orders.addEvent({
        orderId: o.id,
        status: order.status,
        note: "Paiement espèces validé par l'acheteur et le producteur",
        byUserId: null,
      });
      for (const userId of [o.buyerId, ...producers])
        await this.d.notify({
          userId,
          type: 'payment',
          title: 'Paiement espèces validé',
          body: `Commande ${o.reference} : l'acheteur et le producteur ont confirmé. Le reçu est disponible.`,
          link: userId === o.buyerId ? `/orders/${o.id}` : `/producer/orders/${o.id}`,
        });
    }
    return order;
  }

  /** US-FRA-002 · Remise au client sur présentation du code (référence). */
  async pickupByCode(
    kioskId: string,
    code: string,
    byUserId: string,
  ): Promise<OrderRecord | 'not_found' | 'wrong_kiosk' | 'already_used' | 'not_ready'> {
    const ref = code.trim().toUpperCase().replace(/\s+/g, '');
    const o = await this.d.orders.findByReference(ref.startsWith('BZ-') ? ref : `BZ-${ref}`);
    if (!o || o.mode !== 'pickup') return 'not_found';
    if (o.kioskId !== kioskId) return 'wrong_kiosk';
    if (o.status === 'picked_up') return 'already_used';
    if (o.status !== 'ready_for_pickup') return 'not_ready';
    const r = await this.transition(o, 'picked_up', byUserId, 'Code validé au kiosque');
    return typeof r === 'string' ? 'not_ready' : r;
  }

  // ---- Paiement à la livraison : commission réglée par le producteur, confirmation de l'acheteur

  /** SMS à l'acheteur avec le lien de confirmation (sans connexion). */
  private async smsConfirmLink(o: OrderRecord, reminder = false) {
    const buyer = await this.d.users.findById(o.buyerId);
    if (!buyer) return;
    const link = cashConfirmLink(this.d.pwaUrl, o.id, this.d.linkSecret);
    await this.d.sms.send(
      buyer.phone,
      reminder
        ? `BAZILA : avez-vous bien reçu la commande ${o.reference} ? Confirmez ici : ${link}`
        : `BAZILA : commande ${o.reference} livrée. Confirmez la réception ici : ${link}`,
    );
  }

  /**
   * Le producteur règle la commission de sa part (Wave / Orange Money) : nouvelle session de
   * paiement, ou celle déjà ouverte avec le même encaisseur.
   */
  async payCommission(
    o: OrderRecord,
    producerId: string,
    method: 'wave' | 'orange_money',
  ): Promise<CommissionPaymentRecord | CheckoutError> {
    if (o.paymentMethod !== 'cash_on_delivery') return 'not_cash';
    const c = await this.d.commissions.find(o.id, producerId);
    if (!c) return 'not_found';
    if (c.status !== 'due') return 'commission_not_due';
    if (o.status === 'cancelled') return 'bad_transition';
    const provider = this.d.payments[method];
    if (!provider) return 'method_unavailable';
    const pending = (await this.d.commissions.listPayments(c.id)).find(
      (p) => p.status === 'pending' && p.launchUrl && p.provider === provider.name,
    );
    if (pending) return pending;
    const payment = await this.d.commissions.createPayment({
      commissionId: c.id,
      provider: provider.name,
      providerRef: null,
      status: 'pending',
      amountFcfa: c.amountFcfa,
      launchUrl: null,
    });
    const back = `${this.d.pwaUrl}/producer/orders/${o.id}?commission=`;
    const session = await provider.createCheckout({
      paymentId: payment.id,
      reference: `${o.reference}-COM`,
      amountFcfa: c.amountFcfa,
      successUrl: `${back}success`,
      errorUrl: `${back}error`,
    });
    return (await this.d.commissions.updatePayment(payment.id, {
      providerRef: session.providerRef,
      launchUrl: session.launchUrl,
    }))!;
  }

  /**
   * Résultat du paiement d'une commission (webhook ou simulateur). Idempotent. Réglée à temps, la
   * part est validée ; arrivée après l'annulation de la commande, elle est à rembourser.
   */
  async settleCommissionPayment(
    payment: CommissionPaymentRecord,
    status: 'succeeded' | 'failed' | 'cancelled',
  ): Promise<CashCommissionRecord | null> {
    const c = await this.d.commissions.findById(payment.commissionId);
    if (payment.status !== 'pending') return c;
    await this.d.commissions.updatePayment(payment.id, { status });
    if (!c || status !== 'succeeded') return c;
    const o = await this.d.orders.findById(c.orderId);
    if (!o) return c;
    const paid = {
      paidAt: this.now(),
      paidVia: payment.provider,
    };
    const validated = await this.d.commissions.transition(c.id, ['due'], {
      status: 'paid',
      ...paid,
    });
    if (validated) {
      await this.announceValidated(validated, o, 'réglée par le producteur');
      return validated;
    }
    // Paiement arrivé trop tard (commande annulée entre-temps) : l'argent est rendu.
    const late = await this.d.commissions.transition(c.id, ['void'], {
      status: 'to_refund',
      ...paid,
    });
    if (late)
      await this.d.notify({
        userId: c.producerId,
        type: 'payment',
        title: 'Commission à rembourser',
        body: `La commande ${o.reference} était déjà annulée quand votre commission est arrivée : elle vous sera remboursée.`,
        link: `/producer/orders/${o.id}`,
      });
    return late ?? c;
  }

  /**
   * Commissions non réglées dans le délai : la commande est annulée (stock rendu, commissions déjà
   * payées par d'autres producteurs remboursées) et l'acheteur prévenu. Renvoie le nombre annulé.
   */
  async expireCommissions(): Promise<number> {
    const now = this.now().getTime();
    let n = 0;
    for (const c of await this.d.commissions.listAll(['due'])) {
      if (c.dueBy.getTime() > now) continue;
      const o = await this.d.orders.findById(c.orderId);
      if (!o || !['confirmed', 'preparing'].includes(o.status)) {
        await this.d.commissions.transition(c.id, ['due'], { status: 'void' });
        continue;
      }
      const r = await this.transition(
        o,
        'cancelled',
        null,
        'Commission non réglée par le producteur dans le délai',
        { notifyBuyer: false },
      );
      if (typeof r === 'string') continue;
      n++;
      await this.d.notify({
        userId: o.buyerId,
        type: 'payment',
        title: 'Commande annulée',
        body: `Le producteur n'a pas validé la commande ${o.reference} à temps : elle est annulée. Vous n'avez rien à payer.`,
        link: `/orders/${o.id}`,
      });
      const buyer = await this.d.users.findById(o.buyerId);
      if (buyer)
        await this.d.sms.send(
          buyer.phone,
          `BAZILA : la commande ${o.reference} n'a pas été validée par le producteur à temps, elle est annulée. Rien à payer.`,
        );
    }
    return n;
  }

  /**
   * Relances de l'acheteur qui n'a pas confirmé la réception d'une commande payée à la livraison :
   * 24 h puis 72 h après la livraison (ou le départ). Renvoie le nombre de relances envoyées.
   */
  async remindBuyers(): Promise<number> {
    const now = this.now().getTime();
    const AFTER = [24, 72];
    let n = 0;
    for (const o of await this.d.orders.listAll()) {
      if (o.paymentMethod !== 'cash_on_delivery' || o.buyerConfirmedAt) continue;
      if (o.status !== 'in_transit' && o.status !== 'delivered') continue;
      const wait = AFTER[o.buyerReminders];
      if (wait === undefined) continue;
      const since =
        o.deliveredAt ??
        [...(await this.d.orders.listEvents(o.id))].reverse().find((e) => e.status === 'in_transit')
          ?.createdAt ??
        o.updatedAt;
      if (now - since.getTime() < wait * 3_600_000) continue;
      await this.d.orders.update(o.id, { buyerReminders: o.buyerReminders + 1 });
      await this.d.notify({
        userId: o.buyerId,
        type: 'payment',
        title: 'Avez-vous reçu votre commande ?',
        body: `Confirmez la réception de la commande ${o.reference} : c'est ce qui valide la vente du producteur.`,
        link: `/orders/${o.id}`,
      });
      await this.smsConfirmLink(o, true);
      n++;
    }
    return n;
  }

  /**
   * Le producteur signale que la livraison n'a pas eu lieu (acheteur absent, refus…) et demande le
   * remboursement de la commission. Impossible si l'acheteur a confirmé la réception.
   */
  async claimCommission(
    o: OrderRecord,
    producerId: string,
    reason: string,
  ): Promise<CashCommissionRecord | CheckoutError> {
    const c = await this.d.commissions.find(o.id, producerId);
    if (!c) return 'not_found';
    if (o.buyerConfirmedAt) return 'buyer_confirmed';
    const r = await this.d.commissions.transition(c.id, ['paid'], {
      status: 'claimed',
      claimReason: reason,
      claimedAt: this.now(),
    });
    if (!r) return 'commission_not_due';
    await this.d.orders.addEvent({
      orderId: o.id,
      status: o.status,
      note: `Producteur : livraison non effectuée, remboursement de la commission demandé (${reason})`,
      byUserId: producerId,
    });
    return r;
  }

  /** Équipe : accepte (commission à rembourser) ou rejette la réclamation du producteur. */
  async decideCommissionClaim(
    id: string,
    staffId: string,
    approve: boolean,
    note: string | null,
  ): Promise<CashCommissionRecord | 'not_found' | 'bad_transition'> {
    const c = await this.d.commissions.findById(id);
    if (!c) return 'not_found';
    const r = await this.d.commissions.transition(c.id, ['claimed'], {
      status: approve ? 'to_refund' : 'paid',
      decidedBy: staffId,
      decisionNote: note,
    });
    if (!r) return 'bad_transition';
    const o = await this.d.orders.findById(c.orderId);
    const ref = o?.reference ?? '';
    const recredited = approve && o ? await this.recredit(r, o, 'Réclamation acceptée') : false;
    await this.d.notify({
      userId: c.producerId,
      type: 'payment',
      title: approve ? 'Réclamation acceptée' : 'Réclamation refusée',
      body: approve
        ? recredited
          ? `La commission de ${ref} (${c.amountFcfa.toLocaleString('fr-FR')} FCFA) a été rendue sur votre crédit commission.`
          : `La commission de ${ref} (${c.amountFcfa.toLocaleString('fr-FR')} FCFA) va vous être remboursée.`
        : `La commission de ${ref} reste due${note ? ` : ${note}` : '.'}`,
      link: `/producer/orders/${c.orderId}`,
    });
    return recredited ? ((await this.d.commissions.findById(c.id)) ?? r) : r;
  }

  /** Équipe : la commission a été rendue au producteur chez l'opérateur (référence de l'opération). */
  async markCommissionRefunded(
    id: string,
    ref: string,
  ): Promise<CashCommissionRecord | 'not_found' | 'bad_transition'> {
    const c = await this.d.commissions.findById(id);
    if (!c) return 'not_found';
    const r = await this.d.commissions.transition(c.id, ['to_refund'], {
      status: 'refunded',
      refundRef: ref,
      refundedAt: this.now(),
    });
    if (!r) return 'bad_transition';
    const o = await this.d.orders.findById(c.orderId);
    const msg = `BAZILA : commission de la commande ${o?.reference ?? ''} remboursée (${c.amountFcfa.toLocaleString('fr-FR')} FCFA, réf. ${ref}).`;
    await this.d.notify({
      userId: c.producerId,
      type: 'payment',
      title: 'Commission remboursée',
      body: msg.replace('BAZILA : ', ''),
      link: `/producer/orders/${c.orderId}`,
    });
    const p = await this.d.users.findById(c.producerId);
    if (p) await this.d.sms.send(p.phone, msg);
    return r;
  }

  // ---- Crédit commission prépayé (registre `credit`, non remboursable en argent)

  /** Commission réglée (paiement ou crédit) : journal de la commande, producteur et acheteur prévenus. */
  private async announceValidated(c: CashCommissionRecord, o: OrderRecord, how: string) {
    await this.d.orders.addEvent({
      orderId: o.id,
      status: o.status,
      note: `Commission de ${c.amountFcfa.toLocaleString('fr-FR')} FCFA ${how} : commande validée`,
      byUserId: c.producerId,
    });
    await this.d.notify({
      userId: c.producerId,
      type: 'payment',
      title: 'Commande validée ✓',
      body: `Commission de ${o.reference} réglée. Vous pouvez préparer la commande : l'adresse et le numéro de l'acheteur sont disponibles.`,
      link: `/producer/orders/${o.id}`,
    });
    const p = await this.d.users.findById(c.producerId);
    const who = [p?.firstName, p?.lastName].filter(Boolean).join(' ') || 'Le producteur';
    await this.d.notify({
      userId: o.buyerId,
      type: 'payment',
      title: `Commande ${o.reference}`,
      body: `${who} a validé votre commande et va la préparer.`,
      link: `/orders/${o.id}`,
    });
  }

  /** Alerte quand le solde passe sous le seuil réglé par l'administration. */
  private async lowCreditAlert(producerId: string, before: number, after: number) {
    const low = (await this.settings()).commissionCreditLowFcfa;
    if (low <= 0 || before < low || after >= low) return;
    const msg = `Votre crédit commission est bas : ${after.toLocaleString('fr-FR')} FCFA. Rechargez-le pour que vos prochaines commandes payées à la livraison soient validées automatiquement.`;
    await this.d.notify({
      userId: producerId,
      type: 'payment',
      title: 'Crédit commission bas',
      body: msg,
      link: '/producer/credit',
    });
    const p = await this.d.users.findById(producerId);
    if (p) await this.d.sms.send(p.phone, `BAZILA : ${msg}`);
  }

  /**
   * Prélève la commission `due` sur le crédit du producteur et valide sa part. Null si le crédit ne
   * suffit pas ou si la commission n'est plus due. Idempotent (un seul prélèvement par commission).
   */
  private async payFromCredit(
    c: CashCommissionRecord,
    o: OrderRecord,
    opts: { quiet?: boolean } = {},
  ): Promise<CashCommissionRecord | null> {
    if (c.status !== 'due' || o.status === 'cancelled') return null;
    const debit = await this.d.credit.addEntry(
      {
        producerId: c.producerId,
        amountFcfa: -c.amountFcfa,
        kind: 'debit',
        commissionId: c.id,
        topupId: null,
        dedupeKey: `debit:${c.id}`,
        note: `Commission de la commande ${o.reference}`,
        byUserId: null,
      },
      { floor: true },
    );
    if (debit === 'insufficient') return null;
    const validated = await this.d.commissions.transition(c.id, ['due'], {
      status: 'paid',
      paidAt: this.now(),
      paidVia: 'credit',
    });
    if (!validated) {
      // Plus due entre-temps (annulée, payée autrement) : le prélèvement est rendu.
      if (typeof debit !== 'string')
        await this.d.credit.addEntry({
          producerId: c.producerId,
          amountFcfa: c.amountFcfa,
          kind: 'refund',
          commissionId: c.id,
          topupId: null,
          dedupeKey: `refund:${c.id}`,
          note: `Commande ${o.reference} : commission plus due, prélèvement rendu`,
          byUserId: null,
        });
      return null;
    }
    if (typeof debit !== 'string')
      await this.lowCreditAlert(c.producerId, debit.balanceFcfa + c.amountFcfa, debit.balanceFcfa);
    if (opts.quiet)
      await this.d.orders.addEvent({
        orderId: o.id,
        status: o.status,
        note: `Commission de ${c.amountFcfa.toLocaleString('fr-FR')} FCFA prélevée sur le crédit du producteur : commande validée`,
        byUserId: c.producerId,
      });
    else await this.announceValidated(validated, o, 'prélevée sur le crédit du producteur');
    return validated;
  }

  /**
   * Commission `to_refund` prélevée sur le crédit : rendue sur le crédit et close (`refunded`).
   * False si elle avait été payée par Wave / Orange Money (remboursement manuel par l'équipe).
   */
  private async recredit(c: CashCommissionRecord, o: OrderRecord, why: string): Promise<boolean> {
    if (c.paidVia !== 'credit' || c.status !== 'to_refund') return false;
    await this.d.credit.addEntry({
      producerId: c.producerId,
      amountFcfa: c.amountFcfa,
      kind: 'refund',
      commissionId: c.id,
      topupId: null,
      dedupeKey: `refund:${c.id}`,
      note: `${why} : commission de la commande ${o.reference} rendue`,
      byUserId: null,
    });
    await this.d.commissions.transition(c.id, ['to_refund'], {
      status: 'refunded',
      refundRef: 'crédit commission',
      refundedAt: this.now(),
    });
    return true;
  }

  /** Le producteur règle la commission de cette commande avec son crédit. */
  async payCommissionWithCredit(
    o: OrderRecord,
    producerId: string,
  ): Promise<CashCommissionRecord | CheckoutError> {
    if (o.paymentMethod !== 'cash_on_delivery') return 'not_cash';
    const c = await this.d.commissions.find(o.id, producerId);
    if (!c) return 'not_found';
    if (c.status !== 'due') return 'commission_not_due';
    if (o.status === 'cancelled') return 'bad_transition';
    return (await this.payFromCredit(c, o)) ?? 'credit_insufficient';
  }

  /**
   * Commissions encore dues du producteur réglées avec son crédit, les plus anciennes d'abord
   * (après une recharge ou un ajustement). Renvoie le nombre de commandes validées.
   */
  async applyCreditToDue(producerId: string): Promise<number> {
    const now = this.now().getTime();
    const due = (await this.d.commissions.listForProducer(producerId))
      .filter((c) => c.status === 'due' && c.dueBy.getTime() > now)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    let n = 0;
    for (const c of due) {
      const o = await this.d.orders.findById(c.orderId);
      if (!o || !['confirmed', 'preparing'].includes(o.status)) continue;
      if (await this.payFromCredit(c, o)) n++;
    }
    return n;
  }

  /** Recharge du crédit (montant libre au-dessus du minimum technique) : session Wave / Orange Money. */
  async startTopup(
    producerId: string,
    amountFcfa: number,
    method: 'wave' | 'orange_money',
  ): Promise<CreditTopupRecord | CheckoutError> {
    const provider = this.d.payments[method];
    if (!provider) return 'method_unavailable';
    const topup = await this.d.credit.createTopup({
      producerId,
      provider: provider.name,
      providerRef: null,
      status: 'pending',
      amountFcfa,
      launchUrl: null,
    });
    const back = `${this.d.pwaUrl}/producer/credit?topup=`;
    const session = await provider.createCheckout({
      paymentId: topup.id,
      reference: `CREDIT-${topup.id.slice(0, 8).toUpperCase()}`,
      amountFcfa,
      successUrl: `${back}success`,
      errorUrl: `${back}error`,
    });
    return (await this.d.credit.updateTopup(topup.id, {
      providerRef: session.providerRef,
      launchUrl: session.launchUrl,
    }))!;
  }

  /**
   * Résultat d'une recharge (webhook ou simulateur). Idempotent : le crédit n'est ajouté qu'une
   * fois, puis les commandes en attente de commission sont validées si le crédit suffit.
   */
  async settleTopup(
    topup: CreditTopupRecord,
    status: 'succeeded' | 'failed' | 'cancelled',
  ): Promise<CreditTopupRecord | null> {
    const t = await this.d.credit.settleTopup(topup.id, status);
    if (!t || status !== 'succeeded') return t ?? (await this.d.credit.findTopup(topup.id));
    const via =
      t.provider === 'orange_money' ? 'Orange Money' : t.provider === 'wave' ? 'Wave' : t.provider;
    const r = await this.d.credit.addEntry({
      producerId: t.producerId,
      amountFcfa: t.amountFcfa,
      kind: 'topup',
      commissionId: null,
      topupId: t.id,
      dedupeKey: `topup:${t.id}`,
      note: `Recharge ${via}`,
      byUserId: null,
    });
    if (typeof r !== 'string')
      await this.d.notify({
        userId: t.producerId,
        type: 'payment',
        title: 'Crédit rechargé ✓',
        body: `${t.amountFcfa.toLocaleString('fr-FR')} FCFA ajoutés à votre crédit commission. Solde : ${r.balanceFcfa.toLocaleString('fr-FR')} FCFA.`,
        link: '/producer/credit',
      });
    await this.applyCreditToDue(t.producerId);
    return t;
  }

  /**
   * Équipe : ajustement manuel du crédit (motif obligatoire, journalisé par la route). Le solde ne
   * peut pas devenir négatif.
   */
  async adjustCredit(
    producerId: string,
    amountFcfa: number,
    reason: string,
    staffId: string,
  ): Promise<{ entry: CreditEntryRecord; balanceFcfa: number } | 'insufficient'> {
    const r = await this.d.credit.addEntry(
      {
        producerId,
        amountFcfa,
        kind: 'adjustment',
        commissionId: null,
        topupId: null,
        dedupeKey: null,
        note: reason,
        byUserId: staffId,
      },
      { floor: true },
    );
    if (r === 'insufficient') return r;
    if (r === 'duplicate') throw new Error('ajustement sans clé d’unicité refusé comme doublon');
    const sign = amountFcfa > 0 ? '+' : '−';
    await this.d.notify({
      userId: producerId,
      type: 'payment',
      title: 'Crédit commission ajusté',
      body: `${sign}${Math.abs(amountFcfa).toLocaleString('fr-FR')} FCFA par l'équipe Bazila (${reason}). Solde : ${r.balanceFcfa.toLocaleString('fr-FR')} FCFA.`,
      link: '/producer/credit',
    });
    if (amountFcfa > 0) await this.applyCreditToDue(producerId);
    else await this.lowCreditAlert(producerId, r.balanceFcfa - amountFcfa, r.balanceFcfa);
    return r;
  }
}
