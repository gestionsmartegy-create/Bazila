/** Support (API-WEB-010) : tickets et récupérations de compte. */
export type TicketControl = 'identite' | 'double_verification' | 'info';
export type TicketPriority = 'haute' | 'moyenne' | 'normale';
export type TicketStatus = 'ouvert' | 'en_cours' | 'resolu';
export interface Ticket {
  id: string;
  number: number;
  userId: string | null;
  contactPhone: string | null;
  request: string;
  control: TicketControl;
  priority: TicketPriority;
  status: TicketStatus;
  assignedTo: string | null;
  createdBy: string | null;
  firstResponseAt: Date | null;
  resolvedAt: Date | null;
  createdAt: Date;
}
export type NewTicket = Pick<
  Ticket,
  'userId' | 'contactPhone' | 'request' | 'control' | 'priority' | 'createdBy'
>;
export type TicketPatch = Partial<
  Pick<Ticket, 'status' | 'assignedTo' | 'firstResponseAt' | 'resolvedAt'>
>;

export type RecoveryStatus = 'en_attente' | 'approuvee' | 'refusee';
export interface Recovery {
  id: string;
  userId: string;
  newPhone: string;
  ticketId: string | null;
  reason: string;
  requestedBy: string | null;
  decidedBy: string | null;
  status: RecoveryStatus;
  createdAt: Date;
  decidedAt: Date | null;
}

export interface SupportRepo {
  listTickets(): Promise<Ticket[]>;
  findTicket(id: string): Promise<Ticket | null>;
  createTicket(t: NewTicket): Promise<Ticket>;
  updateTicket(id: string, patch: TicketPatch): Promise<Ticket | null>;
  listRecoveries(): Promise<Recovery[]>;
  findRecovery(id: string): Promise<Recovery | null>;
  createRecovery(
    r: Pick<Recovery, 'userId' | 'newPhone' | 'ticketId' | 'reason' | 'requestedBy'>,
  ): Promise<Recovery>;
  decideRecovery(
    id: string,
    status: 'approuvee' | 'refusee',
    decidedBy: string,
  ): Promise<Recovery | null>;
}

export class MemorySupportRepo implements SupportRepo {
  tickets: Ticket[] = [];
  recoveries: Recovery[] = [];
  async listTickets() {
    return [...this.tickets].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  async findTicket(id: string) {
    return this.tickets.find((t) => t.id === id) ?? null;
  }
  async createTicket(t: NewTicket) {
    const row: Ticket = {
      ...t,
      id: `t${this.tickets.length + 1}`,
      number: 9000 + this.tickets.length + 1,
      status: 'ouvert',
      assignedTo: null,
      firstResponseAt: null,
      resolvedAt: null,
      createdAt: new Date(),
    };
    this.tickets.push(row);
    return row;
  }
  async updateTicket(id: string, patch: TicketPatch) {
    const t = this.tickets.find((x) => x.id === id);
    if (!t) return null;
    Object.assign(t, patch);
    return t;
  }
  async listRecoveries() {
    return [...this.recoveries].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  async findRecovery(id: string) {
    return this.recoveries.find((r) => r.id === id) ?? null;
  }
  async createRecovery(
    r: Pick<Recovery, 'userId' | 'newPhone' | 'ticketId' | 'reason' | 'requestedBy'>,
  ) {
    const row: Recovery = {
      ...r,
      id: `r${this.recoveries.length + 1}`,
      decidedBy: null,
      status: 'en_attente',
      createdAt: new Date(),
      decidedAt: null,
    };
    this.recoveries.push(row);
    return row;
  }
  async decideRecovery(id: string, status: 'approuvee' | 'refusee', decidedBy: string) {
    const r = this.recoveries.find((x) => x.id === id);
    if (!r) return null;
    Object.assign(r, { status, decidedBy, decidedAt: new Date() });
    return r;
  }
}
