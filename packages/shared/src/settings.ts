import { z } from 'zod';

/**
 * Règles métier paramétrables (US-ADM-006). Valeurs par défaut issues des maquettes
 * et des placeholders signalés dans les user stories.
 */
export const PlatformSettings = z.object({
  producerCommissionPercent: z.number().min(0).max(100).default(5),
  franchiseCommissionPercent: z.number().min(0).max(100).default(3),
  deliveryFeeFcfa: z.number().int().nonnegative().default(1500),
  withdrawalCapWithoutKycFcfa: z.number().int().nonnegative().default(100_000),
  cashOnDeliveryCapFcfa: z.number().int().nonnegative().default(50_000),
  offerExpiryMinutes: z.number().int().positive().default(120),
  pickupReminderHours: z.number().int().positive().default(48),
  negotiationMinKg: z.number().int().positive().default(50),
  /** Volume publié (kg, produits actifs) au-delà duquel une suroffre est signalée (US-FRA-005). */
  oversupplyThresholdKg: z.number().int().positive().default(5000),
  /** Numéro du support BAZILA (appel / WhatsApp). Placeholder tant que le propriétaire ne l'a pas fourni. */
  supportPhone: z.string().default('+221770000000'),
});
export type PlatformSettings = z.infer<typeof PlatformSettings>;
export const DEFAULT_SETTINGS: PlatformSettings = PlatformSettings.parse({});
