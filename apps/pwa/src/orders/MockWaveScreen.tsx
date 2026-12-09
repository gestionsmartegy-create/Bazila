import { formatFcfa } from '@bazila/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { getMockPayment, settleMockPayment } from '../lib/orders-api.js';
import { useScreenBackground } from '../lib/screen-background.js';
import { BrandMark } from './BrandMark.js';
import { brandOf } from './payment-brand.js';

/** Simulateur de portefeuille Wave / Orange Money (dev / staging uniquement) : confirme ou refuse le paiement. */
export function MockWaveScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { paymentId } = useParams({ strict: false }) as { paymentId: string };
  const q = useQuery({
    queryKey: ['mock-payment', paymentId],
    queryFn: () => getMockPayment(paymentId),
  });
  const settle = useMutation({
    mutationFn: (outcome: 'succeeded' | 'failed' | 'cancelled') =>
      settleMockPayment(paymentId, outcome),
    onSuccess: (r) => void navigate({ to: r.redirect as '/', replace: true }),
  });
  const p = q.data;
  const brand = brandOf(p?.method);
  useScreenBackground(brand.color);
  return (
    <main
      className="flex h-full flex-col items-center justify-center px-page text-center text-white safe-top safe-bottom"
      style={{ backgroundColor: brand.color }}
    >
      <p className="rounded-pill bg-white/20 px-3 py-1 text-caption font-bold">
        {t('mockwave.badge')}
      </p>
      <p className="mx-auto mt-8 flex h-16 w-16 items-center justify-center text-6xl" aria-hidden>
        <BrandMark method={p?.method} plain iconSize={40} />
      </p>
      <h1 className="mt-3 text-title1">{t('mockwave.title', { name: brand.label })}</h1>
      {p ? (
        <>
          <p className="mt-6 text-caption text-white/80">{t('mockwave.payTo')}</p>
          <p className="text-display tabular-nums">{formatFcfa(p.amountFcfa, false)}</p>
          <p className="text-body text-white/80">FCFA · {p.reference}</p>
          {p.status !== 'pending' ? (
            <p className="mt-6 rounded-card bg-white/20 px-4 py-3 text-body">
              {t('mockwave.alreadySettled')}
            </p>
          ) : (
            <div className="mt-10 flex w-full flex-col gap-3">
              <button
                type="button"
                disabled={settle.isPending}
                onClick={() => settle.mutate('succeeded')}
                className="min-h-cta rounded-button bg-white text-body font-bold"
                style={{ color: brand.color }}
              >
                {t('mockwave.confirm', { amount: formatFcfa(p.amountFcfa) })}
              </button>
              <button
                type="button"
                disabled={settle.isPending}
                onClick={() => settle.mutate('failed')}
                className="min-h-cta rounded-button bg-white/20 text-body font-bold text-white"
              >
                {t('mockwave.fail')}
              </button>
              <button
                type="button"
                disabled={settle.isPending}
                onClick={() => settle.mutate('cancelled')}
                className="py-2 text-caption text-white/80"
              >
                {t('mockwave.cancel')}
              </button>
            </div>
          )}
        </>
      ) : null}
    </main>
  );
}
