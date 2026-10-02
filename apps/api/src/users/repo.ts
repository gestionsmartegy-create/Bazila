import type { Language, Role } from '@bazila/shared';

export interface UserRecord {
  id: string;
  phone: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  avatarKey: string | null;
  language: Language;
  region: string | null;
  kycStatus: 'none' | 'pending' | 'approved' | 'rejected';
  pinHash: string | null;
  roles: Role[];
  createdAt: Date;
}

export interface CreateUserInput {
  phone: string;
  firstName: string;
  lastName: string;
  language: Language;
  roles: Role[];
}

export interface UsersRepo {
  findByPhone(phone: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  create(input: CreateUserInput): Promise<UserRecord>;
  setAvatarKey(id: string, key: string): Promise<void>;
  setPinHash(id: string, pinHash: string): Promise<void>;
  addRole(id: string, role: Role): Promise<void>;
}

export class MemoryUsersRepo implements UsersRepo {
  private rows: UserRecord[] = [];
  async findByPhone(phone: string) {
    return this.rows.find((u) => u.phone === phone) ?? null;
  }
  async findById(id: string) {
    return this.rows.find((u) => u.id === id) ?? null;
  }
  async create(i: CreateUserInput) {
    const u: UserRecord = {
      id: `u${this.rows.length + 1}`,
      phone: i.phone,
      firstName: i.firstName,
      lastName: i.lastName,
      email: null,
      avatarKey: null,
      language: i.language,
      region: null,
      kycStatus: 'none',
      pinHash: null,
      roles: i.roles,
      createdAt: new Date(),
    };
    this.rows.push(u);
    return u;
  }
  async setAvatarKey(id: string, key: string) {
    const u = this.rows.find((x) => x.id === id);
    if (u) u.avatarKey = key;
  }
  async setPinHash(id: string, pinHash: string) {
    const u = this.rows.find((x) => x.id === id);
    if (u) u.pinHash = pinHash;
  }
  async addRole(id: string, role: Role) {
    const u = this.rows.find((x) => x.id === id);
    if (u && !u.roles.includes(role)) u.roles.push(role);
  }
}
