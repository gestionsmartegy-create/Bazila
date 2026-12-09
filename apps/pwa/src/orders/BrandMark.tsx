import type { PaymentMethod } from '@bazila/shared';
import { useState } from 'react';
import { brandOf } from './payment-brand.js';

/**
 * Logo du moyen de paiement (Wave, Orange Money), ou son icône au trait si pas de logo / image
 * indisponible : teintée de la couleur de la marque (neutre pour l'espèce), ou `currentColor` en
 * petit (bouton) et quand `plain`.
 */
export function BrandMark({
  method,
  small,
  plain,
  iconSize,
}: {
  method: PaymentMethod | null | undefined;
  small?: boolean;
  /** Icône de repli en `currentColor` (sur un fond déjà aux couleurs de la marque). */
  plain?: boolean;
  iconSize?: number;
}) {
  const b = brandOf(method);
  const [broken, setBroken] = useState(false);
  if (!b.logo || broken) {
    const Icon = b.icon;
    if (small) return <Icon size={iconSize ?? 18} strokeWidth={2} aria-hidden />;
    const tinted = !plain && method !== 'cash_on_delivery';
    return (
      <Icon
        size={iconSize ?? 24}
        strokeWidth={1.75}
        className={tinted || plain ? undefined : 'text-ink-secondary'}
        style={tinted ? { color: b.color } : undefined}
        aria-hidden
      />
    );
  }
  return (
    <img
      src={b.logo}
      alt=""
      onError={() => setBroken(true)}
      className={
        small ? 'h-6 w-6 rounded-[6px] bg-white object-contain' : 'h-full w-full object-contain'
      }
    />
  );
}
