import { formatFcfa, MVP_PAYMENT_METHODS, type PaymentMethod } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { ApiError } from '../lib/api.js';
import { getCart } from '../lib/cart-api.js';
import { checkout } from '../lib/orders-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { getPublicSettings } from '../lib/session-api.js';
import { Check } from 'lucide-react';
import { BrandMark } from './BrandMark.js';
import { brandOf } from './payment-brand.js';

// Free Money retiré de l'offre (les commandes passées restent lisibles).
const METHODS: PaymentMethod[] = ['wave', 'orange_money', 'cash_on_delivery'];

/** US-ACH-007 · Choix du moyen de paiement et création de la commande. */
export function CheckoutScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const cart = useQuery({ queryKey: ['cart'], queryFn: getCart });
  const settings = useQuery({ queryKey: ['settings', 'public'], queryFn: getPublicSettings });
  const [method, setMethod] = useState<PaymentMethod>('wave');
  const c = cart.data;
  const cap =
    (settings.data as { cashOnDeliveryCapFcfa?: number } | undefined)?.cashOnDeliveryCapFcfa ??
    50_000;
  const codDisabled = !c || c.mode !== 'delivery' || c.summary.total > cap;
  // Moyens activés côté serveur (US-ACH-013) ; les autres restent « Bientôt disponible »
  const enabled: readonly PaymentMethod[] = settings.data?.paymentMethods ?? MVP_PAYMENT_METHODS;
  const brand = brandOf(method);
  const pay = useMutation({
    mutationFn: () => checkout(method),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['cart'] });
      void qc.invalidateQueries({ queryKey: ['orders'] });
      if (r.launchUrl) {
        // Wave / Orange Money : on part vers le portefeuille (deep link / page opérateur) ; retour par /orders/:id/payment
        window.location.assign(r.launchUrl);
        return;
      }
      toast(t('checkout.confirmed', { ref: r.order.reference }));
      void navigate({ to: '/orders/$id', params: { id: r.order.id }, replace: true });
    },
    onError: (e) =>
      toast(
        e instanceof ApiError
          ? t(`checkout.errors.${(e.body as { error?: string })?.error ?? 'network'}`, {
              defaultValue: t('phone.errors.network'),
            })
          : t('phone.errors.network'),
      ),
  });
  if (!c) return <main className="h-full bg-surface" />;
  const canPay =
    c.lines.length > 0 &&
    enabled.includes(method) &&
    !(method === 'cash_on_delivery' && codDisabled);

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <ScreenHeader title={t('checkout.title')} onBack={() => void navigate({ to: '/cart' })} />
      <section className="mt-8 text-center">
        <p className="text-caption text-ink-secondary">{t('checkout.amount')}</p>
        <p className="mt-1 text-display tabular-nums">{formatFcfa(c.summary.total, false)}</p>
        <p className="text-body text-ink-secondary">FCFA</p>
        <p className="mt-2 text-caption text-ink-secondary">
          {c.mode === 'delivery'
            ? t('checkout.deliveryTo', { line: c.address?.line ?? '' })
            : t('checkout.pickupAt', { name: c.kiosk?.name ?? '' })}
        </p>
      </section>

      <h2 className="mt-8 text-body font-bold">{t('checkout.choose')}</h2>
      <ul className="mt-3 flex flex-col gap-2" role="radiogroup" aria-label={t('checkout.choose')}>
        {METHODS.map((key) => {
          const soon = !enabled.includes(key);
          const disabled = soon || (key === 'cash_on_delivery' && codDisabled);
          const selected = method === key;
          return (
            <li key={key}>
              <button
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={disabled}
                onClick={() => setMethod(key)}
                className={`flex w-full items-center gap-3 rounded-card border-2 px-4 py-3 text-left ${selected ? 'border-info bg-info-soft' : 'border-transparent bg-bg'} ${disabled ? 'opacity-50' : ''}`}
              >
                <span
                  className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-button bg-surface text-2xl"
                  aria-hidden
                >
                  <BrandMark method={key} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-body font-bold">
                    {t(`checkout.method.${key}.name`)}
                  </span>
                  <span className="block text-caption text-ink-secondary">
                    {soon
                      ? t('checkout.soon')
                      : key === 'cash_on_delivery' && codDisabled
                        ? c.mode !== 'delivery'
                          ? t('checkout.codDeliveryOnly')
                          : t('checkout.codCap', { cap: formatFcfa(cap) })
                        : t(`checkout.method.${key}.hint`)}
                  </span>
                </span>
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-pill border-2 ${selected ? 'border-info bg-info text-white' : 'border-black/15'}`}
                  aria-hidden
                >
                  {selected ? <Check size={14} strokeWidth={2.5} /> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="mt-auto pt-6">
        <Button
          icon={<BrandMark method={method} small />}
          className={brand.ctaClass}
          disabled={!canPay}
          loading={pay.isPending}
          onClick={() => pay.mutate()}
        >
          {method === 'cash_on_delivery'
            ? t('checkout.orderCod')
            : t('checkout.payWith', { name: brand.label })}
        </Button>
        <p className="mt-2 text-center text-caption text-ink-secondary">{t('checkout.secure')}</p>
      </div>
    </main>
  );
}
