/** Réseau de kiosques (API-WEB-009) : dossier d'ouverture en quatre contrôles et supervision. */
export const KIOSK_STEPS = [
  'pre_dossier',
  'audit_terrain',
  'test_encaissement',
  'activation',
] as const;
export type KioskStep = (typeof KIOSK_STEPS)[number];
export type CheckState = 'ok' | 'manquant' | 'en_cours';
export type NetworkStatus = 'a_valider' | 'en_audit' | 'actif' | 'sous_surveillance';

export interface KioskCheck {
  step: KioskStep;
  state: CheckState;
  note: string | null;
  byUserId: string | null;
  updatedAt: Date;
}
export interface NetworkKiosk {
  id: string;
  name: string;
  address: string;
  commune: string | null;
  region: string | null;
  lat: number;
  lng: number;
  phone: string | null;
  franchiseeId: string | null;
  isActive: boolean;
  networkStatus: NetworkStatus;
  activatedAt: Date | null;
  followUpUntil: Date | null;
  surveillanceReason: string | null;
  /** NINEA de l'exploitant : exigé avant l'activation. */
  ninea?: string | null;
  createdAt: Date;
  checks: KioskCheck[];
}
export interface NewNetworkKiosk {
  name: string;
  address: string;
  commune: string | null;
  region: string | null;
  phone: string | null;
  franchiseeId: string | null;
  ninea?: string | null;
}
export type NetworkPatch = Partial<
  Pick<
    NetworkKiosk,
    | 'networkStatus'
    | 'isActive'
    | 'activatedAt'
    | 'followUpUntil'
    | 'surveillanceReason'
    | 'ninea'
    | 'lat'
    | 'lng'
  >
>;

export interface KioskNetworkRepo {
  list(): Promise<NetworkKiosk[]>;
  find(id: string): Promise<NetworkKiosk | null>;
  /** Nouveau dossier : kiosque inactif (invisible des acheteurs) « à valider ». */
  create(k: NewNetworkKiosk): Promise<NetworkKiosk>;
  setCheck(
    kioskId: string,
    step: KioskStep,
    state: CheckState,
    note: string | null,
    byUserId: string,
  ): Promise<void>;
  update(id: string, patch: NetworkPatch): Promise<NetworkKiosk | null>;
}

export class MemoryKioskNetworkRepo implements KioskNetworkRepo {
  rows: NetworkKiosk[] = [];
  async list() {
    return [...this.rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  async find(id: string) {
    return this.rows.find((k) => k.id === id) ?? null;
  }
  async create(k: NewNetworkKiosk) {
    const row: NetworkKiosk = {
      ...k,
      id: `k${this.rows.length + 1}`,
      lat: 0,
      lng: 0,
      isActive: false,
      networkStatus: 'a_valider',
      activatedAt: null,
      followUpUntil: null,
      surveillanceReason: null,
      createdAt: new Date(),
      checks: [],
    };
    this.rows.push(row);
    return row;
  }
  async setCheck(
    kioskId: string,
    step: KioskStep,
    state: CheckState,
    note: string | null,
    byUserId: string,
  ) {
    const k = this.rows.find((x) => x.id === kioskId);
    if (!k) return;
    k.checks = [
      ...k.checks.filter((c) => c.step !== step),
      { step, state, note, byUserId, updatedAt: new Date() },
    ];
  }
  async update(id: string, patch: NetworkPatch) {
    const k = this.rows.find((x) => x.id === id);
    if (!k) return null;
    Object.assign(k, patch);
    return k;
  }
}
