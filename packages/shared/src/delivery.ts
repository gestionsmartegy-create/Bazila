import { z } from 'zod';

/**
 * Zones de livraison (décision du 2026-12-13) : frais fixe par zone, déterminé par le département de
 * l'adresse de l'acheteur. Les zones sont paramétrables par l'admin (réglage `deliveryZones`).
 */
export const DeliveryZone = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9-]+$/),
  name: z.string().trim().min(1).max(60),
  feeFcfa: z.number().int().nonnegative().max(1_000_000),
  /** Départements couverts, tels qu'écrits dans `SENEGAL_REGIONS` (ex. « Pikine »). */
  departments: z.array(z.string().trim().min(1).max(60)).max(60),
  active: z.boolean(),
});
export type DeliveryZone = z.infer<typeof DeliveryZone>;

export const DeliveryZones = z
  .array(DeliveryZone)
  .max(50)
  .refine((zs) => new Set(zs.map((z) => z.id)).size === zs.length, {
    message: 'Identifiants de zone en double',
  })
  .refine(
    (zs) => {
      const deps = zs.filter((z) => z.active).flatMap((z) => z.departments);
      return new Set(deps).size === deps.length;
    },
    { message: 'Un département ne peut appartenir qu’à une seule zone active' },
  );

export const DEFAULT_DELIVERY_ZONES: DeliveryZone[] = [
  { id: 'dakar', name: 'Dakar intra-muros', feeFcfa: 2000, departments: ['Dakar'], active: true },
  {
    id: 'banlieue',
    name: 'Banlieue',
    feeFcfa: 3000,
    departments: ['Pikine', 'Guédiawaye', 'Keur Massar', 'Rufisque'],
    active: true,
  },
];

/**
 * - `zone` : frais fixe de la zone (jusqu'au plafond de poids) ;
 * - `franchise` : hors zone, mais un kiosque de la région livre (frais franchisé) ;
 * - `over_weight` : au-delà du plafond, frais à convenir avec le producteur (hors total) ;
 * - `not_served` : adresse pas encore prise en charge ;
 * - `address_incomplete` : adresse sans département, impossible de situer la zone.
 */
export type DeliveryStatus =
  'zone' | 'franchise' | 'over_weight' | 'not_served' | 'address_incomplete';

export interface DeliveryQuote {
  status: DeliveryStatus;
  zoneName: string | null;
  /** Montant inclus dans le total (0 quand il est à convenir ou impossible). */
  feeFcfa: number;
  maxKg: number;
  weightKg: number;
}

/** Livraison possible : la commande peut être passée (frais inclus ou à convenir). */
export const isDeliverable = (s: DeliveryStatus) =>
  s === 'zone' || s === 'franchise' || s === 'over_weight';

export function quoteDelivery(input: {
  department: string | null;
  region: string | null;
  weightKg: number;
  zones: DeliveryZone[];
  maxKg: number;
  franchiseFeeFcfa: number;
  /** Un kiosque actif (franchisé) existe dans la région de l'adresse. */
  kioskInRegion: boolean;
}): DeliveryQuote {
  const base = { maxKg: input.maxKg, weightKg: input.weightKg };
  const { department } = input;
  if (!department || !input.region)
    return { ...base, status: 'address_incomplete', zoneName: null, feeFcfa: 0 };
  const zone = input.zones.find((z) => z.active && z.departments.includes(department));
  if (!zone && !input.kioskInRegion)
    return { ...base, status: 'not_served', zoneName: null, feeFcfa: 0 };
  if (input.weightKg > input.maxKg)
    return { ...base, status: 'over_weight', zoneName: zone?.name ?? null, feeFcfa: 0 };
  if (zone) return { ...base, status: 'zone', zoneName: zone.name, feeFcfa: zone.feeFcfa };
  return { ...base, status: 'franchise', zoneName: null, feeFcfa: input.franchiseFeeFcfa };
}
