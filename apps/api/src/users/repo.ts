import type { Language, Role } from '@bazila/shared';

export type KycStatus = 'none' | 'pending' | 'approved' | 'rejected';

export interface UserRecord {
  id: string;
  phone: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  avatarKey: string | null;
  language: Language;
  region: string | null;
  department: string | null;
  commune: string | null;
  /** Surface en dixièmes d'hectare. */
  surfaceDha: number | null;
  bio: string | null;
  kycStatus: KycStatus;
  kycRejectionReason: string | null;
  kycSubmittedAt: Date | null;
  profileVisibility: 'all' | 'verified';
  locationSharing: 'region' | 'none';
  notificationPrefs: string | null;
  deletionRequestedAt: Date | null;
  pinHash: string | null;
  isSuspended: boolean;
  /** Label « Certifié BAZILA » (producteur ou kiosque), posé par l'Admin. */
  isCertified: boolean;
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

export type ProfilePatch = Partial<
  Pick<
    UserRecord,
    | 'firstName'
    | 'lastName'
    | 'email'
    | 'bio'
    | 'language'
    | 'region'
    | 'department'
    | 'commune'
    | 'surfaceDha'
    | 'profileVisibility'
    | 'locationSharing'
    | 'notificationPrefs'
    | 'deletionRequestedAt'
    | 'kycStatus'
    | 'kycRejectionReason'
    | 'kycSubmittedAt'
    | 'avatarKey'
  >
>;

export interface KycDocument {
  id: string;
  userId: string;
  type: 'cni_front' | 'cni_back' | 'selfie' | 'farm' | 'display';
  objectKey: string;
  contentType: string;
  createdAt: Date;
}

export interface UsersRepo {
  findByPhone(phone: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  create(input: CreateUserInput): Promise<UserRecord>;
  update(id: string, patch: ProfilePatch): Promise<UserRecord | null>;
  setAvatarKey(id: string, key: string): Promise<void>;
  setPinHash(id: string, pinHash: string): Promise<void>;
  addRole(id: string, role: Role): Promise<void>;
  listKycDocuments(userId: string): Promise<KycDocument[]>;
  addKycDocument(d: Omit<KycDocument, 'id' | 'createdAt'>): Promise<KycDocument>;
  deleteKycDocument(id: string, userId: string): Promise<KycDocument | null>;
  /** Administration (US-ADM-003/005). */
  listAll(): Promise<UserRecord[]>;
  setSuspended(id: string, suspended: boolean): Promise<void>;
  setCertified(id: string, certified: boolean): Promise<void>;
  removeRole(id: string, role: Role): Promise<void>;
  /** Habilitations individuelles de l'équipe interne (API-WEB-002). */
  listGrants(id: string): Promise<string[]>;
  /** Récupération de compte confirmée (API-WEB-010) : nouveau numéro, jamais par le seul support. */
  setPhone(id: string, phone: string): Promise<void>;
  setGrant(id: string, permission: string, on: boolean, grantedBy: string | null): Promise<void>;
  /** Comptes dont la suppression a été demandée avant `before` et pas encore effacés. */
  listDeletionDue(before: Date): Promise<string[]>;
  /**
   * Efface le compte : données personnelles vidées, numéro libéré, rôles, appareils, adresses,
   * pièces KYC, favoris, paniers, offres et notifications supprimés, annonces archivées.
   * Les commandes et paiements restent (obligations comptables), rattachés au compte anonyme.
   * Renvoie les clés des fichiers à supprimer du stockage.
   */
  anonymize(id: string, now: Date): Promise<string[]>;
}

/** Préfixe du numéro d'un compte effacé : libère le vrai numéro et empêche toute connexion. */
export const DELETED_PHONE_PREFIX = 'deleted:';

export class MemoryUsersRepo implements UsersRepo {
  private rows: UserRecord[] = [];
  private docs: KycDocument[] = [];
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
      department: null,
      commune: null,
      surfaceDha: null,
      bio: null,
      kycStatus: 'none',
      kycRejectionReason: null,
      kycSubmittedAt: null,
      profileVisibility: 'all',
      locationSharing: 'region',
      notificationPrefs: null,
      deletionRequestedAt: null,
      pinHash: null,
      isSuspended: false,
      isCertified: false,
      roles: i.roles,
      createdAt: new Date(),
    };
    this.rows.push(u);
    return u;
  }
  async update(id: string, patch: ProfilePatch) {
    const u = this.rows.find((x) => x.id === id);
    if (!u) return null;
    Object.assign(u, patch);
    return u;
  }
  async setAvatarKey(id: string, key: string) {
    await this.update(id, { avatarKey: key });
  }
  async setPinHash(id: string, pinHash: string) {
    const u = this.rows.find((x) => x.id === id);
    if (u) u.pinHash = pinHash;
  }
  async addRole(id: string, role: Role) {
    const u = this.rows.find((x) => x.id === id);
    if (u && !u.roles.includes(role)) u.roles.push(role);
  }
  async listKycDocuments(userId: string) {
    return this.docs.filter((d) => d.userId === userId);
  }
  async addKycDocument(d: Omit<KycDocument, 'id' | 'createdAt'>) {
    const row: KycDocument = { ...d, id: `k${this.docs.length + 1}`, createdAt: new Date() };
    this.docs = [...this.docs.filter((x) => !(x.userId === d.userId && x.type === d.type)), row];
    return row;
  }
  async deleteKycDocument(id: string, userId: string) {
    const d = this.docs.find((x) => x.id === id && x.userId === userId) ?? null;
    this.docs = this.docs.filter((x) => x !== d);
    return d;
  }
  async listAll() {
    return [...this.rows];
  }
  async setSuspended(id: string, suspended: boolean) {
    const u = this.rows.find((x) => x.id === id);
    if (u) u.isSuspended = suspended;
  }
  async setCertified(id: string, certified: boolean) {
    const u = this.rows.find((x) => x.id === id);
    if (u) u.isCertified = certified;
  }
  grants = new Map<string, Set<string>>();
  async setPhone(id: string, phone: string) {
    const u = this.rows.find((x) => x.id === id);
    if (u) u.phone = phone;
  }
  async listGrants(id: string) {
    return [...(this.grants.get(id) ?? [])].sort();
  }
  async setGrant(id: string, permission: string, on: boolean) {
    const set = this.grants.get(id) ?? new Set<string>();
    if (on) set.add(permission);
    else set.delete(permission);
    this.grants.set(id, set);
  }
  async removeRole(id: string, role: Role) {
    const u = this.rows.find((x) => x.id === id);
    if (u) u.roles = u.roles.filter((r) => r !== role);
  }
  async listDeletionDue(before: Date) {
    return this.rows
      .filter(
        (u) =>
          u.deletionRequestedAt &&
          u.deletionRequestedAt < before &&
          !u.phone.startsWith(DELETED_PHONE_PREFIX),
      )
      .map((u) => u.id);
  }
  async anonymize(id: string) {
    const u = this.rows.find((x) => x.id === id);
    if (!u) return [];
    const keys = [
      ...(u.avatarKey ? [u.avatarKey] : []),
      ...this.docs.filter((d) => d.userId === id).map((d) => d.objectKey),
    ];
    this.docs = this.docs.filter((d) => d.userId !== id);
    this.grants.delete(id);
    Object.assign(u, anonymousFields(id));
    u.roles = [];
    return keys;
  }
}

/** Valeurs d'un compte effacé (communes aux dépôts mémoire et Drizzle). */
export function anonymousFields(id: string) {
  return {
    phone: `${DELETED_PHONE_PREFIX}${id}`,
    firstName: 'Compte',
    lastName: 'supprimé',
    email: null,
    avatarKey: null,
    region: null,
    department: null,
    commune: null,
    surfaceDha: null,
    bio: null,
    kycRejectionReason: null,
    notificationPrefs: null,
    pinHash: null,
    isSuspended: true,
    isCertified: false,
  };
}
