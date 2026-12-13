/** API-WEB-017 · Identifiants de l'équipe (email + mot de passe + 2FA). */
export interface StaffCredential {
  userId: string;
  email: string;
  passwordHash: string;
  /** Secret TOTP chiffré ; null tant que la 2FA n'est pas activée. */
  totpSecret: string | null;
  totpPendingSecret: string | null;
  totpEnabledAt: Date | null;
  totpLastStep: number | null;
  /** 2FA exigée à la connexion (réglée par un Super Admin ; toujours exigée pour un Super Admin). */
  totpRequired: boolean;
  /** Empreintes des codes de secours restants. */
  recoveryCodes: string[];
  passwordUpdatedAt: Date;
}

export interface StaffCredentialsRepo {
  findByEmail(email: string): Promise<StaffCredential | null>;
  findByUserId(userId: string): Promise<StaffCredential | null>;
  /** Crée ou remplace l'email et le mot de passe. `resetTotp` oblige à réenrôler la 2FA. */
  setPassword(
    userId: string,
    email: string,
    passwordHash: string,
    resetTotp: boolean,
  ): Promise<void>;
  setPendingTotp(userId: string, encryptedSecret: string): Promise<void>;
  enableTotp(
    userId: string,
    encryptedSecret: string,
    recoveryHashes: string[],
    step: number,
  ): Promise<void>;
  setTotpLastStep(userId: string, step: number): Promise<void>;
  setRecoveryCodes(userId: string, recoveryHashes: string[]): Promise<void>;
  /** Exige ou non la 2FA ; la désactiver efface l'application d'authentification enrôlée. */
  setTotpRequired(userId: string, required: boolean): Promise<void>;
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export class MemoryStaffCredentialsRepo implements StaffCredentialsRepo {
  readonly rows = new Map<string, StaffCredential>();

  async findByEmail(email: string) {
    const e = normalizeEmail(email);
    return [...this.rows.values()].find((r) => r.email === e) ?? null;
  }
  async findByUserId(userId: string) {
    return this.rows.get(userId) ?? null;
  }
  async setPassword(userId: string, email: string, passwordHash: string, resetTotp: boolean) {
    const prev = this.rows.get(userId);
    const keepTotp = prev && !resetTotp;
    this.rows.set(userId, {
      userId,
      email: normalizeEmail(email),
      passwordHash,
      totpSecret: keepTotp ? prev.totpSecret : null,
      totpPendingSecret: null,
      totpEnabledAt: keepTotp ? prev.totpEnabledAt : null,
      totpLastStep: keepTotp ? prev.totpLastStep : null,
      totpRequired: prev?.totpRequired ?? true,
      recoveryCodes: keepTotp ? prev.recoveryCodes : [],
      passwordUpdatedAt: new Date(),
    });
  }
  private patch(userId: string, p: Partial<StaffCredential>) {
    const r = this.rows.get(userId);
    if (r) this.rows.set(userId, { ...r, ...p });
  }
  async setPendingTotp(userId: string, encryptedSecret: string) {
    this.patch(userId, { totpPendingSecret: encryptedSecret });
  }
  async enableTotp(
    userId: string,
    encryptedSecret: string,
    recoveryHashes: string[],
    step: number,
  ) {
    this.patch(userId, {
      totpSecret: encryptedSecret,
      totpPendingSecret: null,
      totpEnabledAt: new Date(),
      totpLastStep: step,
      recoveryCodes: recoveryHashes,
    });
  }
  async setTotpLastStep(userId: string, step: number) {
    this.patch(userId, { totpLastStep: step });
  }
  async setRecoveryCodes(userId: string, recoveryHashes: string[]) {
    this.patch(userId, { recoveryCodes: recoveryHashes });
  }
  async setTotpRequired(userId: string, required: boolean) {
    this.patch(
      userId,
      required
        ? { totpRequired: true }
        : {
            totpRequired: false,
            totpSecret: null,
            totpPendingSecret: null,
            totpEnabledAt: null,
            totpLastStep: null,
            recoveryCodes: [],
          },
    );
  }
}
