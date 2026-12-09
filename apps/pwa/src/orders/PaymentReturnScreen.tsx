import { Check, CircleCheck, CircleX, Hourglass, Package, X } from 'lucide-react';
import { formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getOrder, payAgain } from '../lib/orders-api.js';
import { isNative } from '../lib/platform.js';
import { getAccessToken } from '../lib/session.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { BrandMark } from './BrandMark.js';
import { brandOf, confirmsOnPhone } from './payment-brand.js';

const MAX_WAIT_MS = 3 * 60_000;

/** US-ACH-007 · Retour de paiement : on interroge le serveur jusqu'à la confirmation (webhook), 3 min max. */
export function PaymentReturnScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { id } = useParams({ strict: false }) as { id: string };
  const search = useSearch({ strict: false }) as { result?: string };
  const started = useRef(Date.now());
  const [timedOut, setTimedOut] = useState(false);
  // Ouverte dans le navigateur sans session : on vient de l'app (Wave / Max it renvoient vers le web).
  const bridge = !isNative() && !getAccessToken();
  const appUrl = `bazila://orders/${id}/payment${search.result ? `?result=${search.result}` : ''}`;
  useEffect(() => {
    if (bridge) window.location.href = appUrl;
  }, [bridge, appUrl]);
  const q = useQuery({
    enabled: !bridge,
    queryKey: ['orders', 'detail', id],
    queryFn: () => getOrder(id),
    refetchInterval: (query) =>
      query.state.data?.status === 'pending_payment' && !timedOut ? 2500 : false,
  });
  const o = q.data;
  useEffect(() => {
    if (!o || o.status !== 'pending_payment') return;
    const left = MAX_WAIT_MS - (Date.now() - started.current);
    const id2 = setTimeout(() => setTimedOut(true), Math.max(0, left));
    return () => clearTimeout(id2);
  }, [o]);
  useEffect(() => {
    if (o && o.status !== 'pending_payment') void qc.invalidateQueries({ queryKey: ['orders'] });
  }, [o, qc]);
  const retry = useMutation({
    mutationFn: () => payAgain(id),
    onSuccess: (r) => r.launchUrl && window.location.assign(r.launchUrl),
  });
  if (bridge)
    return (
      <main className="flex h-full flex-col items-center justify-center bg-surface px-page text-center safe-top safe-bottom">
        {search.result === 'error' ? (
          <CircleX size={40} strokeWidth={1.5} aria-hidden />
        ) : (
          <CircleCheck size={40} strokeWidth={1.5} aria-hidden />
        )}
        <h1 className="mt-5 text-title1">
          {search.result === 'error' ? t('payreturn.failed') : t('payreturn.done')}
        </h1>
        <p className="mt-2 text-body text-ink-secondary">{t('payreturn.backToAppHint')}</p>
        <div className="mt-8 w-full">
          <Button onClick={() => (window.location.href = appUrl)}>
            {t('payreturn.backToApp')}
          </Button>
        </div>
      </main>
    );
  if (!o)
    return q.isError ? (
      <main className="flex h-full flex-col items-center justify-center bg-surface px-page text-center safe-top safe-bottom">
        <h1 className="text-title1">{t('payreturn.slow')}</h1>
        <div className="mt-8 w-full">
          <Button variant="secondary" onClick={() => void navigate({ to: '/orders' })}>
            {t('payreturn.myOrders')}
          </Button>
        </div>
      </main>
    ) : (
      <main className="h-full bg-surface" />
    );
  const brand = brandOf(o.paymentMethod);
  const failed =
    o.payment?.status === 'failed' ||
    o.payment?.status === 'cancelled' ||
    search.result === 'error';
  const paid = o.status !== 'pending_payment' && o.status !== 'cancelled';

  return (
    <main className="flex h-full flex-col items-center justify-center bg-surface px-page text-center safe-top safe-bottom">
      {paid ? (
        <>
          <span
            className="flex h-24 w-24 items-center justify-center rounded-pill bg-primary-soft text-primary"
            aria-hidden
          >
            <Check size={44} strokeWidth={2} />
          </span>
          <h1 className="mt-5 text-title1">{t('payreturn.paid')}</h1>
          <p className="mt-2 text-body text-ink-secondary">
            {t('payreturn.paidHint', { ref: o.reference, total: formatFcfa(o.totalFcfa) })}
          </p>
          <div className="mt-8 w-full">
            <Button
              icon={<Package size={18} strokeWidth={2} />}
              onClick={() => void navigate({ to: '/orders/$id', params: { id }, replace: true })}
            >
              {t('payreturn.track')}
            </Button>
          </div>
        </>
      ) : failed &&
        !q.isFetching &&
        (o.payment?.status !== 'pending' || search.result === 'error') ? (
        <>
          <span
            className="flex h-24 w-24 items-center justify-center rounded-pill bg-destructive-soft text-destructive"
            aria-hidden
          >
            <X size={44} strokeWidth={2} />
          </span>
          <h1 className="mt-5 text-title1">{t('payreturn.failed')}</h1>
          <p className="mt-2 text-body text-ink-secondary">{t('payreturn.failedHint')}</p>
          <div className="mt-8 flex w-full flex-col gap-2">
            <Button
              icon={<BrandMark method={o.paymentMethod} small />}
              className={brand.ctaClass}
              loading={retry.isPending}
              onClick={() => retry.mutate()}
            >
              {t('payreturn.retry', { name: brand.label })}
            </Button>
            <Button variant="secondary" onClick={() => void navigate({ to: '/cart' })}>
              {t('payreturn.backToCart')}
            </Button>
          </div>
        </>
      ) : timedOut ? (
        <>
          <Hourglass size={40} strokeWidth={1.5} aria-hidden />
          <h1 className="mt-5 text-title1">{t('payreturn.slow')}</h1>
          <p className="mt-2 text-body text-ink-secondary">
            {t('payreturn.slowHint', { ref: o.reference, name: brand.label })}
          </p>
          <div className="mt-8 w-full">
            <Button variant="secondary" onClick={() => void navigate({ to: '/orders' })}>
              {t('payreturn.myOrders')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <span
            className="h-12 w-12 animate-spin rounded-pill border-4 border-info/30 border-t-info"
            aria-hidden
          />
          <h1 className="mt-6 text-title1">
            {confirmsOnPhone(o.paymentMethod) ? t('payreturn.onPhone') : t('payreturn.checking')}
          </h1>
          <p className="mt-2 text-body text-ink-secondary">
            {t('payreturn.checkingHint', { ref: o.reference, name: brand.label })}
          </p>
        </>
      )}
    </main>
  );
}
