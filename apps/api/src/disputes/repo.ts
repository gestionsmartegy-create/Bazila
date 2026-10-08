export type DisputeType = 'quality' | 'quantity' | 'payment' | 'other';
export type DisputeStatus = 'open' | 'in_progress' | 'resolved';
export type DisputeResolution = 'refund_full' | 'refund_partial' | 'rejected';
export interface DisputeRecord {
  id: string;
  number: number;
  orderId: string;
  openedBy: string;
  producerId: string | null;
  type: DisputeType;
  description: string;
  status: DisputeStatus;
  resolution: DisputeResolution | null;
  refundFcfa: number;
  adminNote: string | null;
  assignedTo: string | null;
  firstResponseAt: Date | null;
  createdAt: Date;
  resolvedAt: Date | null;
}
export interface DisputesRepo {
  create(
    d: Omit<
      DisputeRecord,
      | 'id'
      | 'number'
      | 'createdAt'
      | 'resolvedAt'
      | 'status'
      | 'resolution'
      | 'refundFcfa'
      | 'adminNote'
      | 'assignedTo'
      | 'firstResponseAt'
    >,
  ): Promise<DisputeRecord>;
  findById(id: string): Promise<DisputeRecord | null>;
  findByOrder(orderId: string): Promise<DisputeRecord | null>;
  list(status?: DisputeStatus): Promise<DisputeRecord[]>;
  listForProducer(producerId: string): Promise<DisputeRecord[]>;
  update(
    id: string,
    patch: Partial<
      Pick<
        DisputeRecord,
        | 'status'
        | 'resolution'
        | 'refundFcfa'
        | 'adminNote'
        | 'resolvedAt'
        | 'assignedTo'
        | 'firstResponseAt'
      >
    >,
  ): Promise<DisputeRecord | null>;
}
export class MemoryDisputesRepo implements DisputesRepo {
  rows: DisputeRecord[] = [];
  async create(
    d: Omit<
      DisputeRecord,
      | 'id'
      | 'number'
      | 'createdAt'
      | 'resolvedAt'
      | 'status'
      | 'resolution'
      | 'refundFcfa'
      | 'adminNote'
      | 'assignedTo'
      | 'firstResponseAt'
    >,
  ) {
    const row: DisputeRecord = {
      ...d,
      id: `d${this.rows.length + 1}`,
      number: this.rows.length + 1,
      status: 'open',
      resolution: null,
      refundFcfa: 0,
      adminNote: null,
      assignedTo: null,
      firstResponseAt: null,
      createdAt: new Date(),
      resolvedAt: null,
    };
    this.rows.push(row);
    return row;
  }
  async findById(id: string) {
    return this.rows.find((r) => r.id === id) ?? null;
  }
  async findByOrder(orderId: string) {
    return [...this.rows].reverse().find((r) => r.orderId === orderId) ?? null;
  }
  async list(status?: DisputeStatus) {
    return this.rows
      .filter((r) => !status || r.status === status)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  async listForProducer(producerId: string) {
    return this.rows.filter((r) => r.producerId === producerId);
  }
  async update(id: string, patch: Partial<DisputeRecord>) {
    const r = this.rows.find((x) => x.id === id);
    if (!r) return null;
    Object.assign(r, patch);
    return r;
  }
}
