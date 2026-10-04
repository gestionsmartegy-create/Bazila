import type { MarketPrice } from '../producer/repo.js';
import type { LabelProgress, PriceAlert } from './repo.js';

export const LABEL_RULES = { minSales: 5, minRatingX10: 45, trainingModules: 5, steps: 6 } as const;
export const ALERT_RULES = { priceStep: 10, minIntervalMs: 24 * 60 * 60_000 } as const;

export type LabelStepKey = 'kyc' | 'sales' | 'rating' | 'training' | 'inspection' | 'final';
export interface LabelStep {
  key: LabelStepKey;
  done: boolean;
  /** Étape en cours (mise en avant). */
  current: boolean;
  /** Progression partielle (formation). */
  progressPct?: number;
  detail?:
    | { module: number; total: number }
    | { count: number; min: number }
    | { rating: number | null; min: number };
}

/**
 * US-PROD-012 · Les étapes 1-3 découlent des données (KYC, ventes, note), la 4 de la formation,
 * la 5 et la 6 sont validées par l'Admin (inspection, puis `isCertified`).
 */
export function labelStatus(input: {
  kycApproved: boolean;
  salesCount: number;
  ratingX10: number | null;
  certified: boolean;
  progress: LabelProgress;
}) {
  const training = Math.min(
    LABEL_RULES.trainingModules,
    Math.max(0, input.progress.trainingModule),
  );
  const steps: LabelStep[] = [
    { key: 'kyc', done: input.kycApproved, current: false },
    {
      key: 'sales',
      done: input.salesCount >= LABEL_RULES.minSales,
      current: false,
      detail: { count: input.salesCount, min: LABEL_RULES.minSales },
    },
    {
      key: 'rating',
      done: input.ratingX10 !== null && input.ratingX10 >= LABEL_RULES.minRatingX10,
      current: false,
      detail: {
        rating: input.ratingX10 === null ? null : input.ratingX10 / 10,
        min: LABEL_RULES.minRatingX10 / 10,
      },
    },
    {
      key: 'training',
      done: training >= LABEL_RULES.trainingModules,
      current: false,
      progressPct: Math.round((training / LABEL_RULES.trainingModules) * 100),
      detail: { module: training, total: LABEL_RULES.trainingModules },
    },
    { key: 'inspection', done: input.progress.inspectionDone, current: false },
    { key: 'final', done: input.certified, current: false },
  ];
  // Label obtenu : toutes les étapes sont considérées validées (l'admin a certifié).
  if (input.certified) for (const s of steps) s.done = true;
  const first = steps.find((s) => !s.done);
  if (first) first.current = true;
  const score = steps.reduce((acc, s) => acc + (s.done ? 1 : (s.progressPct ?? 0) / 100), 0);
  return {
    certified: input.certified,
    progressPct: input.certified ? 100 : Math.round((score / LABEL_RULES.steps) * 100),
    steps,
  };
}

/** Alertes dont le seuil est franchi et qui n'ont pas été notifiées depuis 24 h (envoi push/SMS branché avec pg-boss). */
export function dueAlerts(
  alerts: PriceAlert[],
  prices: MarketPrice[],
  now = new Date(),
): PriceAlert[] {
  const byName = new Map(prices.map((p) => [p.searchName, p]));
  return alerts.filter((a) => {
    if (!a.active) return false;
    const p = byName.get(a.searchName);
    if (!p || p.pricePerKg < a.thresholdPricePerKg) return false;
    return (
      !a.lastNotifiedAt || now.getTime() - a.lastNotifiedAt.getTime() >= ALERT_RULES.minIntervalMs
    );
  });
}

export const isTriggered = (a: PriceAlert, prices: MarketPrice[]) => {
  const p = prices.find((x) => x.searchName === a.searchName);
  return Boolean(p && p.pricePerKg >= a.thresholdPricePerKg);
};
