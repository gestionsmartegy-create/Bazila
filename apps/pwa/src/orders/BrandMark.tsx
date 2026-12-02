import type { PaymentMethod } from '@bazila/shared';
import { useState } from 'react';
import { brandOf } from './payment-brand.js';

/** Logo du moyen de paiement (Wave, Orange Money), ou son emoji si pas de logo / image indisponible. */
export function BrandMark({
  method,
  small,
}: {
  method: PaymentMethod | null | undefined;
  small?: boolean;
}) {
  const b = brandOf(method);
  const [broken, setBroken] = useState(false);
  if (!b.logo || broken) return <>{b.icon}</>;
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
