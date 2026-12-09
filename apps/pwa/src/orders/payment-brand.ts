import type { PaymentMethod } from '@bazila/shared';
import { Banknote, Smartphone, type LucideIcon } from 'lucide-react';

/** Identité visuelle et libellés de chaque moyen de paiement (US-ACH-007 / US-ACH-013). */
export interface PaymentBrand {
  /** Icône au trait de repli (si pas de logo / image indisponible). */
  icon: LucideIcon;
  /** Logo officiel (servi depuis /payments), affiché à la place de l'icône. */
  logo?: string;
  /** Classe du CTA « Payer avec … ». */
  ctaClass: string;
  /** Couleur de fond du simulateur de portefeuille. */
  color: string;
  /** Nom affiché dans les messages (« la confirmation de … »). */
  label: string;
}

export const PAYMENT_BRANDS: Record<PaymentMethod, PaymentBrand> = {
  wave: {
    icon: Smartphone,
    logo: '/payments/wave.png',
    ctaClass: '!bg-info',
    color: '#1DC3F0',
    label: 'Wave',
  },
  orange_money: {
    icon: Smartphone,
    logo: '/payments/orange-money.png',
    ctaClass: '!bg-[#FF7900]',
    color: '#FF7900',
    label: 'Orange Money',
  },
  free_money: {
    icon: Smartphone,
    ctaClass: '!bg-[#CD1E25]',
    color: '#CD1E25',
    label: 'Free Money',
  },
  cash_on_delivery: {
    icon: Banknote,
    ctaClass: '',
    color: '#1DC3F0',
    label: 'paiement à la livraison',
  },
};

export const brandOf = (m: PaymentMethod | null | undefined): PaymentBrand =>
  PAYMENT_BRANDS[m ?? 'wave'] ?? PAYMENT_BRANDS.wave;

/** Moyen confirmé par l'opérateur sur le téléphone de l'acheteur (push USSD / Max it) plutôt que par redirection. */
export const confirmsOnPhone = (m: PaymentMethod | null | undefined) =>
  m === 'orange_money' || m === 'free_money';
