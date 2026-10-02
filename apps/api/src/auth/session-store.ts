export interface RememberedDevice {
  id: string;
  userId: string;
  tokenHash: string;
  deviceName: string | null;
  userAgent: string | null;
  createdAt: Date;
  lastUsedAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface PasskeyRecord {
  id: string;
  userId: string;
  publicKey: string;
  counter: number;
  transports: string[] | null;
  deviceName: string | null;
  backedUp: boolean;
  createdAt: Date;
  lastUsedAt: Date | null;
}

export interface LockRecord {
  phone: string;
  failedCount: number;
  lockedUntil: Date | null;
}

export interface SessionStore {
  createRemembered(
    d: Omit<RememberedDevice, 'id' | 'createdAt' | 'lastUsedAt' | 'revokedAt'>,
  ): Promise<RememberedDevice>;
  findRemembered(tokenHash: string): Promise<RememberedDevice | null>;
  touchRemembered(id: string, at: Date): Promise<void>;
  revokeRemembered(id: string, at: Date): Promise<void>;
  listRemembered(userId: string): Promise<RememberedDevice[]>;

  createPasskey(p: Omit<PasskeyRecord, 'createdAt' | 'lastUsedAt'>): Promise<PasskeyRecord>;
  findPasskey(id: string): Promise<PasskeyRecord | null>;
  listPasskeys(userId: string): Promise<PasskeyRecord[]>;
  updatePasskeyCounter(id: string, counter: number, at: Date): Promise<void>;
  deletePasskey(id: string, userId: string): Promise<void>;

  getLock(phone: string): Promise<LockRecord | null>;
  setLock(l: LockRecord): Promise<void>;
}

export class MemorySessionStore implements SessionStore {
  private devices: RememberedDevice[] = [];
  private keys: PasskeyRecord[] = [];
  private locks = new Map<string, LockRecord>();

  async createRemembered(
    d: Omit<RememberedDevice, 'id' | 'createdAt' | 'lastUsedAt' | 'revokedAt'>,
  ) {
    const row: RememberedDevice = {
      ...d,
      id: `d${this.devices.length + 1}`,
      createdAt: new Date(),
      lastUsedAt: new Date(),
      revokedAt: null,
    };
    this.devices.push(row);
    return row;
  }
  async findRemembered(tokenHash: string) {
    return this.devices.find((d) => d.tokenHash === tokenHash) ?? null;
  }
  async touchRemembered(id: string, at: Date) {
    const d = this.devices.find((x) => x.id === id);
    if (d) d.lastUsedAt = at;
  }
  async revokeRemembered(id: string, at: Date) {
    const d = this.devices.find((x) => x.id === id);
    if (d) d.revokedAt = at;
  }
  async listRemembered(userId: string) {
    return this.devices.filter((d) => d.userId === userId && !d.revokedAt);
  }
  async createPasskey(p: Omit<PasskeyRecord, 'createdAt' | 'lastUsedAt'>) {
    const row: PasskeyRecord = { ...p, createdAt: new Date(), lastUsedAt: null };
    this.keys.push(row);
    return row;
  }
  async findPasskey(id: string) {
    return this.keys.find((k) => k.id === id) ?? null;
  }
  async listPasskeys(userId: string) {
    return this.keys.filter((k) => k.userId === userId);
  }
  async updatePasskeyCounter(id: string, counter: number, at: Date) {
    const k = this.keys.find((x) => x.id === id);
    if (k) {
      k.counter = counter;
      k.lastUsedAt = at;
    }
  }
  async deletePasskey(id: string, userId: string) {
    this.keys = this.keys.filter((k) => !(k.id === id && k.userId === userId));
  }
  async getLock(phone: string) {
    return this.locks.get(phone) ?? null;
  }
  async setLock(l: LockRecord) {
    this.locks.set(l.phone, l);
  }
}
