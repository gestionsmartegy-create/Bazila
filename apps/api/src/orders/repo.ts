import type { FulfilmentMode, OrderStatus, PaymentMethod, ProductCategory } from '@bazila/shared';

export interface OrderRecord {
  id: string;
  reference: string;
  buyerId: string;
  status: OrderStatus;
  mode: FulfilmentMode;
  paymentMethod: PaymentMethod;
  addressLine: string | null;
  addressLandmark: string | null;
  addressLat: number | null;
  addressLng: number | null;
  contactPhone: string | null;
  kioskId: string | null;
  subtotalFcfa: number;
  deliveryFeeFcfa: number;
  /** Zone de livraison retenue au moment de la commande (ex. « Banlieue »), ou null. */
  deliveryZone: string | null;
  /** Plus de 20 kg : frais de livraison à convenir avec le producteur, hors total. */
  deliveryFeeToAgree: boolean;
  totalFcfa: number;
  commissionFcfa: number;
  itemCount: number;
  etaLabel: string | null;
  agentName: string | null;
  agentPhone: string | null;
  confirmedAt: Date | null;
  deliveredAt: Date | null;
  cancelledAt: Date | null;
  cancelRequestedAt: Date | null;
  cancelReason: string | null;
  refundStatus: RefundStatus;
  refundedAt: Date | null;
  refundRef: string | null;
  buyerConfirmedAt: Date | null;
  cashConfirmations: Record<string, string>;
  /** Espèces : relances envoyées à l'acheteur pour confirmer la réception. */
  buyerReminders: number;
  /** Heure à laquelle la commande doit être prête (temps de préparation annoncé). */
  readyBy: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
export type RefundStatus = 'none' | 'to_refund' | 'refunded';
export interface OrderItemRecord {
  id: string;
  orderId: string;
  productId: string | null;
  producerId: string;
  productName: string;
  category: ProductCategory;
  qtyKg: number;
  unitPricePerKg: number;
  lineTotalFcfa: number;
  commissionFcfa: number;
  negotiated: boolean;
  /** Étape de la part de ce producteur. */
  status: OrderStatus;
  fulfilledAt: Date | null;
}
export interface OrderEventRecord {
  id: string;
  orderId: string;
  status: OrderStatus;
  note: string | null;
  byUserId: string | null;
  createdAt: Date;
}
export type PaymentStatus = 'pending' | 'succeeded' | 'failed' | 'cancelled';
export interface PaymentRecord {
  id: string;
  orderId: string;
  provider: string;
  providerRef: string | null;
  status: PaymentStatus;
  amountFcfa: number;
  launchUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type NewOrder = Omit<
  OrderRecord,
  | 'id'
  | 'createdAt'
  | 'updatedAt'
  | 'confirmedAt'
  | 'deliveredAt'
  | 'cancelledAt'
  | 'cancelRequestedAt'
  | 'cancelReason'
  | 'refundStatus'
  | 'refundedAt'
  | 'refundRef'
  | 'buyerConfirmedAt'
  | 'cashConfirmations'
  | 'buyerReminders'
  | 'readyBy'
  | 'deliveryZone'
  | 'deliveryFeeToAgree'
> & { deliveryZone?: string | null; deliveryFeeToAgree?: boolean };
export type NewOrderItem = Omit<OrderItemRecord, 'id' | 'orderId' | 'status' | 'fulfilledAt'>;
export type OrderPatch = Partial<
  Pick<
    OrderRecord,
    | 'status'
    | 'etaLabel'
    | 'agentName'
    | 'agentPhone'
    | 'confirmedAt'
    | 'deliveredAt'
    | 'cancelledAt'
    | 'cancelRequestedAt'
    | 'cancelReason'
    | 'refundStatus'
    | 'refundedAt'
    | 'refundRef'
    | 'buyerConfirmedAt'
    | 'cashConfirmations'
    | 'buyerReminders'
    | 'readyBy'
  >
>;

export interface OrdersRepo {
  create(o: NewOrder, items: NewOrderItem[]): Promise<OrderRecord>;
  findById(id: string): Promise<OrderRecord | null>;
  findByReference(reference: string): Promise<OrderRecord | null>;
  listForBuyer(buyerId: string): Promise<OrderRecord[]>;
  listForProducer(producerId: string): Promise<OrderRecord[]>;
  listForKiosk(kioskId: string): Promise<OrderRecord[]>;
  /** Les plus récentes d'abord ; 500 au plus sauf `unlimited` (tableaux de bord, rapports). */
  listAll(opts?: { unlimited?: boolean }): Promise<OrderRecord[]>;
  /** Finance : toutes les commandes, lignes et paiements, sans limite (3 lectures). */
  listEverything(): Promise<{
    orders: OrderRecord[];
    items: OrderItemRecord[];
    payments: PaymentRecord[];
  }>;
  update(id: string, patch: OrderPatch): Promise<OrderRecord | null>;
  listItems(orderId: string): Promise<OrderItemRecord[]>;
  listItemsForProducer(producerId: string): Promise<OrderItemRecord[]>;
  listItemsForOrders(orderIds: string[]): Promise<OrderItemRecord[]>;
  /** Change l'étape des lignes d'une commande (toutes, ou celles d'un producteur). */
  setItemsStatus(
    orderId: string,
    status: OrderStatus,
    opts?: { producerId?: string; onlyIds?: string[]; fulfilledAt?: Date },
  ): Promise<void>;
  addEvent(e: Omit<OrderEventRecord, 'id' | 'createdAt'>): Promise<OrderEventRecord>;
  listEvents(orderId: string): Promise<OrderEventRecord[]>;
  createPayment(p: Omit<PaymentRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<PaymentRecord>;
  findPayment(id: string): Promise<PaymentRecord | null>;
  findPaymentByRef(providerRef: string): Promise<PaymentRecord | null>;
  listPayments(orderId: string): Promise<PaymentRecord[]>;
  updatePayment(
    id: string,
    patch: Partial<Pick<PaymentRecord, 'status' | 'providerRef' | 'launchUrl'>>,
  ): Promise<PaymentRecord | null>;
}

export class MemoryOrdersRepo implements OrdersRepo {
  orders: OrderRecord[] = [];
  items: OrderItemRecord[] = [];
  events: OrderEventRecord[] = [];
  payments: PaymentRecord[] = [];
  private seq = 0;
  async create(o: NewOrder, items: NewOrderItem[]) {
    const now = new Date();
    const row: OrderRecord = {
      deliveryZone: null,
      deliveryFeeToAgree: false,
      ...o,
      id: `o${++this.seq}`,
      confirmedAt: null,
      deliveredAt: null,
      cancelledAt: null,
      cancelRequestedAt: null,
      cancelReason: null,
      refundStatus: 'none',
      refundedAt: null,
      refundRef: null,
      buyerConfirmedAt: null,
      cashConfirmations: {},
      buyerReminders: 0,
      readyBy: null,
      createdAt: now,
      updatedAt: now,
    };
    this.orders.push(row);
    for (const it of items)
      this.items.push({
        ...it,
        id: `oi${this.items.length + 1}`,
        orderId: row.id,
        status: o.status,
        fulfilledAt: null,
      });
    return row;
  }
  async findById(id: string) {
    return this.orders.find((o) => o.id === id) ?? null;
  }
  async findByReference(reference: string) {
    return this.orders.find((o) => o.reference === reference) ?? null;
  }
  private sorted(list: OrderRecord[]) {
    return [...list].sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id),
    );
  }
  async listForBuyer(buyerId: string) {
    return this.sorted(this.orders.filter((o) => o.buyerId === buyerId));
  }
  async listForProducer(producerId: string) {
    const ids = new Set(
      this.items.filter((i) => i.producerId === producerId).map((i) => i.orderId),
    );
    return this.sorted(this.orders.filter((o) => ids.has(o.id)));
  }
  async listForKiosk(kioskId: string) {
    return this.sorted(this.orders.filter((o) => o.kioskId === kioskId));
  }
  async listAll() {
    return this.sorted(this.orders);
  }
  async listEverything() {
    return { orders: this.sorted(this.orders), items: this.items, payments: this.payments };
  }
  async update(id: string, patch: OrderPatch) {
    const o = this.orders.find((x) => x.id === id);
    if (!o) return null;
    Object.assign(o, patch, { updatedAt: new Date() });
    return o;
  }
  async listItems(orderId: string) {
    return this.items.filter((i) => i.orderId === orderId);
  }
  async listItemsForProducer(producerId: string) {
    return this.items.filter((i) => i.producerId === producerId);
  }
  async listItemsForOrders(orderIds: string[]) {
    const set = new Set(orderIds);
    return this.items.filter((i) => set.has(i.orderId));
  }
  async setItemsStatus(
    orderId: string,
    status: OrderStatus,
    opts: { producerId?: string; onlyIds?: string[]; fulfilledAt?: Date } = {},
  ) {
    for (const i of this.items) {
      if (i.orderId !== orderId) continue;
      if (opts.producerId && i.producerId !== opts.producerId) continue;
      if (opts.onlyIds && !opts.onlyIds.includes(i.id)) continue;
      i.status = status;
      if (opts.fulfilledAt && !i.fulfilledAt) i.fulfilledAt = opts.fulfilledAt;
    }
  }
  async addEvent(e: Omit<OrderEventRecord, 'id' | 'createdAt'>) {
    const row: OrderEventRecord = {
      ...e,
      id: `ev${this.events.length + 1}`,
      createdAt: new Date(),
    };
    this.events.push(row);
    return row;
  }
  async listEvents(orderId: string) {
    return this.events
      .filter((e) => e.orderId === orderId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  }
  async createPayment(p: Omit<PaymentRecord, 'id' | 'createdAt' | 'updatedAt'>) {
    const now = new Date();
    const row: PaymentRecord = {
      ...p,
      id: `pay${this.payments.length + 1}`,
      createdAt: now,
      updatedAt: now,
    };
    this.payments.push(row);
    return row;
  }
  async findPayment(id: string) {
    return this.payments.find((p) => p.id === id) ?? null;
  }
  async findPaymentByRef(providerRef: string) {
    return this.payments.find((p) => p.providerRef === providerRef) ?? null;
  }
  async listPayments(orderId: string) {
    return this.payments.filter((p) => p.orderId === orderId);
  }
  async updatePayment(id: string, patch: Partial<PaymentRecord>) {
    const p = this.payments.find((x) => x.id === id);
    if (!p) return null;
    Object.assign(p, patch, { updatedAt: new Date() });
    return p;
  }
}
