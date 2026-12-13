import type { Permission } from '@bazila/shared';
import type { Inbox } from '../lib/admin-api';

export interface NavItem {
  path: string;
  label: string;
  /** Fil d'Ariane et eyebrow : « Conformité / Validation KYC ». */
  section: string;
  code: string;
  group: 'Pilotage' | 'Configuration';
  permission: Permission;
  count?: keyof Inbox['counts'];
  icon: string;
}

/** Les 13 rubriques du Figma admin (A01–A16), dans l'ordre du menu. */
export const NAV: NavItem[] = [
  {
    path: '/',
    label: 'Vue d’ensemble',
    section: 'Pilotage',
    code: 'A01',
    group: 'Pilotage',
    permission: 'dashboard.view',
    icon: 'grid',
  },
  {
    path: '/utilisateurs',
    label: 'Utilisateurs',
    section: 'Base utilisateurs',
    code: 'A02',
    group: 'Pilotage',
    permission: 'users.view',
    icon: 'users',
  },
  {
    path: '/kyc',
    label: 'Validation KYC',
    section: 'Conformité',
    code: 'A03',
    group: 'Pilotage',
    permission: 'kyc.view',
    count: 'kyc',
    icon: 'shield',
  },
  {
    path: '/commandes',
    label: 'Commandes',
    section: 'Opérations',
    code: 'A04',
    group: 'Pilotage',
    permission: 'orders.view',
    count: 'orders',
    icon: 'box',
  },
  {
    path: '/transactions',
    label: 'Transactions',
    section: 'Opérations',
    code: 'A05',
    group: 'Pilotage',
    permission: 'transactions.view',
    icon: 'swap',
  },
  {
    path: '/paiements',
    label: 'Paiements',
    section: 'Trésorerie',
    code: 'A07',
    group: 'Pilotage',
    permission: 'payouts.view',
    count: 'payouts',
    icon: 'wallet',
  },
  {
    path: '/commissions-especes',
    label: 'Commissions espèces',
    section: 'Trésorerie',
    code: 'A07b',
    group: 'Pilotage',
    permission: 'orders.view',
    icon: 'wallet',
  },
  {
    path: '/credit-commission',
    label: 'Crédit commission',
    section: 'Trésorerie',
    code: 'A07c',
    group: 'Pilotage',
    permission: 'payouts.view',
    icon: 'wallet',
  },
  {
    path: '/finance',
    label: 'Finance',
    section: 'Trésorerie',
    code: 'A08',
    group: 'Pilotage',
    permission: 'reports.view',
    icon: 'chart',
  },
  {
    path: '/litiges',
    label: 'Litiges',
    section: 'Service qualité',
    code: 'A09',
    group: 'Pilotage',
    permission: 'disputes.manage',
    count: 'disputes',
    icon: 'alert',
  },
  {
    path: '/kiosques',
    label: 'Kiosques',
    section: 'Réseau physique',
    code: 'A10',
    group: 'Pilotage',
    permission: 'kiosks.view',
    count: 'kiosks',
    icon: 'store',
  },
  {
    path: '/stocks',
    label: 'Stocks',
    section: 'Réseau physique',
    code: 'A10b',
    group: 'Pilotage',
    permission: 'kiosks.view',
    icon: 'box',
  },
  {
    path: '/promotions',
    label: 'Promotions',
    section: 'Marché',
    code: 'A10c',
    group: 'Pilotage',
    permission: 'kiosks.view',
    icon: 'tag',
  },
  {
    path: '/support',
    label: 'Support',
    section: 'Assistance utilisateurs',
    code: 'A12',
    group: 'Pilotage',
    permission: 'support.view',
    count: 'support',
    icon: 'help',
  },
  {
    path: '/acces',
    label: 'Accès & rôles',
    section: 'Gouvernance interne',
    code: 'A13',
    group: 'Configuration',
    permission: 'roles.manage',
    icon: 'key',
  },
  {
    path: '/securite',
    label: 'Sécurité',
    section: 'Protection de la plateforme',
    code: 'A14',
    group: 'Configuration',
    permission: 'security.view',
    count: 'security',
    icon: 'lock',
  },
  {
    path: '/rapports',
    label: 'Rapports',
    section: 'Pilotage',
    code: 'A15',
    group: 'Configuration',
    permission: 'reports.view',
    icon: 'file',
  },
  {
    path: '/parametres',
    label: 'Paramètres',
    section: 'Administration',
    code: 'A16',
    group: 'Configuration',
    permission: 'settings.view',
    icon: 'sliders',
  },
];

export const navFor = (path: string) =>
  NAV.find((n) =>
    n.path === '/' ? path === '/' : path === n.path || path.startsWith(`${n.path}/`),
  );

const P: Record<string, string> = {
  grid: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  users:
    '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.8c1.6.8 2.6 2.6 3 5.2"/>',
  shield:
    '<path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.1 7.5 9.5 4.3-1.4 7.5-4.9 7.5-9.5V6z"/><path d="m8.8 12 2.2 2.2 4.4-4.4"/>',
  box: '<path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9"/>',
  swap: '<path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18M16 14.5h2"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4.5M12 17.5v.01"/>',
  store:
    '<path d="M4 9.5 5.5 4h13L20 9.5"/><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5.5 12v8h13v-8M10 20v-5h4v5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8 1c0 1.7-2.4 2.2-2.4 3.7M12 17v.01"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l2.5 2.5M14.5 8.5 17 11"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  file: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5M8.5 13h7M8.5 16.5h5"/>',
  sliders:
    '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  tag: '<path d="M3 12V4.5A1.5 1.5 0 0 1 4.5 3H12l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  panel: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/>',
  out: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16l-4-4 4-4M6 12h10"/>',
};
export const iconPath = (name: string) => P[name] ?? '';
