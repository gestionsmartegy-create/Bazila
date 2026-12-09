import { Store } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getKiosks, type KioskDto } from '../lib/cart-api.js';

interface Props {
  open: boolean;
  selectedId: string | null;
  onSelect: (k: KioskDto) => void;
  onClose: () => void;
}

/** Feuille de choix du kiosque : triés par distance si la position est autorisée (US-ACH-005). */
export function KioskPicker({ open, selectedId, onSelect, onClose }: Props) {
  const { t } = useTranslation();
  const [pos, setPos] = useState<{ lat: number; lng: number } | undefined>();
  useEffect(() => {
    if (!open || pos || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (p) => setPos({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => {},
      { timeout: 5000, maximumAge: 600_000 },
    );
  }, [open, pos]);
  const kiosks = useQuery({
    queryKey: ['kiosks', pos],
    queryFn: () => getKiosks(pos),
    enabled: open,
    staleTime: 300_000,
  });
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end bg-black/40"
      role="presentation"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="kiosk-title"
        className="max-h-[80vh] w-full overflow-y-auto rounded-t-[28px] bg-surface px-page pt-5 safe-bottom"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-pill bg-black/15" aria-hidden />
        <h2 id="kiosk-title" className="text-title2">
          {t('cart.chooseKiosk')}
        </h2>
        <p className="text-caption text-ink-secondary">
          {pos ? t('cart.kioskSortedByDistance') : t('cart.kioskNoPosition')}
        </p>
        <ul className="mt-3 flex flex-col gap-2 pb-4">
          {(kiosks.data ?? []).map((k) => (
            <li key={k.id}>
              <button
                type="button"
                onClick={() => onSelect(k)}
                className={`flex w-full items-start gap-3 rounded-card border-2 px-4 py-3 text-left ${selectedId === k.id ? 'border-primary bg-primary-soft' : 'border-transparent bg-bg'}`}
              >
                <Store
                  size={24}
                  strokeWidth={1.75}
                  className="shrink-0 text-ink-secondary"
                  aria-hidden
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-bold">{k.name}</span>
                  <span className="block truncate text-caption text-ink-secondary">
                    {k.address} · {k.openingHours}
                  </span>
                </span>
                {k.distanceKm !== null ? (
                  <span className="shrink-0 text-caption font-semibold text-ink-secondary">
                    {k.distanceKm} km
                  </span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
