import { z } from 'zod';
import { DEFAULT_DELIVERY_ZONES, DeliveryZones } from './delivery.js';

/**
 * Crédit commission : recharge minimale (contrainte technique des encaisseurs, montant libre au-delà)
 * et maximale (évite une faute de frappe à six zéros).
 */
export const COMMISSION_CREDIT_MIN_TOPUP_FCFA = 100;
export const COMMISSION_CREDIT_MAX_TOPUP_FCFA = 1_000_000;

/**
 * Règles métier paramétrables (US-ADM-006). Valeurs par défaut issues des maquettes
 * et des placeholders signalés dans les user stories.
 */
export const PlatformSettings = z.object({
  producerCommissionPercent: z.number().min(0).max(100).default(5),
  franchiseCommissionPercent: z.number().min(0).max(100).default(3),
  /**
   * Paiement à la livraison : délai (heures) laissé au producteur pour régler la commission de la
   * commande et la valider ; passé ce délai, la commande est annulée.
   */
  cashCommissionPayHours: z.number().int().min(1).max(72).default(6),
  /**
   * Crédit commission prépayé : sous ce solde (FCFA), le producteur est prévenu (notification et
   * SMS) qu'il doit recharger. 0 désactive l'alerte.
   */
  commissionCreditLowFcfa: z.number().int().min(0).max(1_000_000).default(1000),
  /** Zones de livraison et frais fixe de chacune, selon le département de l'acheteur. */
  deliveryZones: DeliveryZones.default(DEFAULT_DELIVERY_ZONES),
  /** Le frais fixe s'applique jusqu'à ce poids ; au-delà, la livraison est à convenir. */
  deliveryMaxKg: z.number().int().positive().max(10_000).default(20),
  /** Hors zone, quand un franchisé de la région assure la livraison. */
  franchiseDeliveryFeeFcfa: z.number().int().nonnegative().default(2000),
  withdrawalCapWithoutKycFcfa: z.number().int().nonnegative().default(100_000),
  cashOnDeliveryCapFcfa: z.number().int().nonnegative().default(50_000),
  offerExpiryMinutes: z.number().int().positive().default(120),
  pickupReminderHours: z.number().int().positive().default(48),
  negotiationMinKg: z.number().int().positive().default(50),
  /** Volume publié (kg, produits actifs) au-delà duquel une suroffre est signalée (US-FRA-005). */
  oversupplyThresholdKg: z.number().int().positive().default(5000),
  /** Numéro du support BAZILA (appel / WhatsApp). Placeholder tant que le propriétaire ne l'a pas fourni. */
  supportPhone: z.string().default('+221770000000'),
  /** Admin web A16 (API-WEB-014) : second contrôle des dossiers KYC à risque élevé. */
  kycDualControlHighRisk: z.boolean().default(false),
  /** Au-delà de ce montant, un retrait exige deux approbateurs distincts (décision du 2026-10-07). */
  payoutDualApprovalThresholdFcfa: z.number().int().min(10_000).max(5_000_000).default(500_000),
  /** Résumé opérationnel envoyé chaque matin à l'équipe. */
  dailySummaryEnabled: z.boolean().default(true),
  /** Alerte automatique quand le stock d'un kiosque passe sous le seuil. */
  kioskStockAlertEnabled: z.boolean().default(true),
  /** Délai cible de première réponse à un litige. */
  disputeFirstResponseHours: z.number().int().positive().default(4),
});
export type PlatformSettings = z.infer<typeof PlatformSettings>;
export const DEFAULT_SETTINGS: PlatformSettings = PlatformSettings.parse({});

/**
 * Modification partielle des règles : uniquement les champs envoyés. Avec Zod 4, `.partial()` garde
 * les `.default()` et remplirait tous les champs absents avec leur valeur par défaut : chaque
 * enregistrement d'un réglage écraserait alors tous les autres. On retire donc les défauts.
 */
export const PlatformSettingsPatch = z
  .object(
    Object.fromEntries(
      Object.entries(PlatformSettings.shape).map(([k, v]) => [k, v.unwrap().optional()]),
    ) as {
      [K in keyof typeof PlatformSettings.shape]: z.ZodOptional<
        ReturnType<(typeof PlatformSettings.shape)[K]['unwrap']>
      >;
    },
  )
  .strict();
export type PlatformSettingsPatch = z.infer<typeof PlatformSettingsPatch>;
