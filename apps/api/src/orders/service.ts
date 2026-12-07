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
import type { PaymentProvider } from '../payments/provider.js';
import type { ProducerRepo } from '../producer/repo.js';
import type { SmsProvider } from '../sms/provider.js';
import type { UsersRepo } from '../users/repo.js';
import type { NewOrderItem, OrderRecord, OrdersRepo, PaymentRecord } from './repo.js';

export type CheckoutError =
  | 'cart_empty'
  | 'cart_unavailable'
  | 'address_required'
  | 'kiosk_required'
  | 'cod_delivery_only'
  | 'cod_over_cap'
  | 'method_unavailable'
  | 'not_found'
  | 'forbidden'
  | 'bad_transition'
  | 'already_paid'
  | 'not_cash';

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
export const ACTIVE_STATUSES: OrderStatus[] = [
  'pending_payment',
  'confirmed',
  'preparing',
  'in_transit',
  'ready_for_pickup',
];

export interface OrderServiceDeps {
  orders: OrdersRepo;
  cart: CartRepo;
  cartDeps: CartDeps;
  producer: ProducerRepo;
  users: UsersRepo;
  settings: SettingsService | null;
  defaults: PlatformSettings;
  payments: PaymentProvider;
  notify: Notifier;
  sms: SmsProvider;
  pwaUrl: string;
  now?: () => Date;
  /** Appelé quand une commande est livrée / récupérée (entrées de stock kiosque, US-FRA-003). */
  onFulfilled?: (order: OrderRecord, items: import('./repo.js').OrderItemRecord[]) => Promise<void>;
}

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

  /** US-ACH-007 · Crée la commande depuis le panier ; Wave → session de paiement, espèces → confirmée. */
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
    if (cart.mode === 'pickup' && !cart.kiosk) return 'kiosk_required';
    const s = await this.settings();
    if (method === 'orange_money' || method === 'free_money') return 'method_unavailable';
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
    const payment = await this.d.orders.createPayment({
      orderId: order.id,
      provider: this.d.payments.name,
      providerRef: null,
      status: 'pending',
      amountFcfa: order.totalFcfa,
      launchUrl: null,
    });
    const session = await this.d.payments.createCheckout({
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
  ): Promise<OrderRecord> {
    if (order.status !== 'pending_payment') return order;
    const items = await this.d.orders.listItems(order.id);
    for (const it of items) {
      if (!it.productId) continue;
      const p = await this.d.producer.findOwned(it.productId, it.producerId);
      if (p)
        await this.d.producer.update(p.id, it.producerId, {
          quantityKg: Math.max(0, p.quantityKg - it.qtyKg),
        });
    }
    await this.d.cart.clearItems(order.buyerId);
    const updated = (await this.d.orders.update(order.id, {
      status: 'confirmed',
      confirmedAt: this.now(),
    }))!;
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
    for (const pid of producers) {
      const mine = items.filter((i) => i.producerId === pid);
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
    if (status === 'succeeded') return this.confirm(order, null, 'Paiement Wave reçu');
    return order;
  }

  async cancelByBuyer(orderId: string, buyerId: string): Promise<OrderRecord | CheckoutError> {
    const o = await this.d.orders.findById(orderId);
    if (!o) return 'not_found';
    if (o.buyerId !== buyerId) return 'forbidden';
    if (o.status !== 'pending_payment' && o.status !== 'confirmed') return 'bad_transition';
    return this.transition(o, 'cancelled', buyerId, "Annulée par l'acheteur");
  }

  /** Changement d'état par le producteur, le kiosque ou l'admin, avec notification de l'acheteur. */
  async transition(
    o: OrderRecord,
    to: OrderStatus,
    byUserId: string | null,
    note: string | null,
  ): Promise<OrderRecord | CheckoutError> {
    if (!canTransition(o.status, to)) return 'bad_transition';
    const patch: Parameters<OrdersRepo['update']>[1] = { status: to };
    if (to === 'delivered' || to === 'picked_up') patch.deliveredAt = this.now();
    if (to === 'cancelled') patch.cancelledAt = this.now();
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
    }
    const updated = (await this.d.orders.update(o.id, patch))!;
    await this.d.orders.addEvent({ orderId: o.id, status: to, note, byUserId });
    if ((to === 'delivered' || to === 'picked_up') && this.d.onFulfilled)
      await this.d.onFulfilled(updated, await this.d.orders.listItems(o.id));
    if (byUserId !== o.buyerId) {
      const body: Partial<Record<OrderStatus, string>> = {
        preparing: `Votre commande ${o.reference} est en préparation chez le producteur.`,
        in_transit:
          o.mode === 'delivery'
            ? `Votre commande ${o.reference} est en route (${o.etaLabel ?? '24–48h'}).`
            : `Votre commande ${o.reference} est en route vers le kiosque.`,
        ready_for_pickup: `Votre commande ${o.reference} est disponible au kiosque. Montrez votre code ${o.reference} pour la retirer.`,
        delivered: `Votre commande ${o.reference} a été livrée. Merci ! Vous pouvez l'évaluer.`,
        picked_up: `Commande ${o.reference} récupérée au kiosque. Merci !`,
        cancelled: `Votre commande ${o.reference} a été annulée.`,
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
   * Paiement en espèces : l'acheteur confirme avoir reçu et payé, chaque producteur confirme
   * avoir reçu l'argent. Le paiement espèces passe à « réussi » seulement quand tous ont confirmé.
   * Idempotent : une confirmation déjà enregistrée ne change rien.
   */
  async confirmCash(
    o: OrderRecord,
    by: { role: 'buyer' } | { role: 'producer'; producerId: string },
  ): Promise<OrderRecord | CheckoutError> {
    if (o.paymentMethod !== 'cash_on_delivery') return 'not_cash';
    if (!['in_transit', 'delivered', 'picked_up'].includes(o.status)) return 'bad_transition';
    const items = await this.d.orders.listItems(o.id);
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
}
