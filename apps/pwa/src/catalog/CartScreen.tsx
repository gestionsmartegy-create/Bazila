import { Check, Handshake, ShoppingCart, Store, Truck, X } from 'lucide-react';
import { formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { expiresIn } from '../lib/offers-api.js';
import { KioskPicker } from '../cart/KioskPicker.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { TabBar } from '../components/TabBar.js';
import { patchCart, type CartDto } from '../lib/cart-api.js';
import { AddressTypeIcon } from '../components/AddressTypeIcon.js';
import { emojiFor } from '../lib/catalog-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { getAccessToken } from '../lib/session.js';
import { useServerCart, useSetCartItem } from './cart-store.js';

/** US-ACH-005 · Mon panier : lignes, mode de réception (livraison / retrait kiosque), récapitulatif. */
export function CartScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const cart = useServerCart();
  const setItem = useSetCartItem();
  const [pickKiosk, setPickKiosk] = useState(false);
  const patch = useMutation({
    mutationFn: patchCart,
    onSuccess: (d) => qc.setQueryData<CartDto>(['cart'], d),
  });
  const c = cart.data;

  if (!getAccessToken()) {
    return (
      <main className="flex h-full flex-col bg-bg px-page safe-top">
        <ScreenHeader title={t('cart.title')} />
        <div className="mt-16 text-center text-ink-secondary">
          <ShoppingCart size={40} strokeWidth={1.5} className="mx-auto" aria-hidden />
          <p className="mt-2 text-body">{t('cart.loginRequired')}</p>
          <Button className="mt-4" onClick={() => void navigate({ to: '/onboarding/role' })}>
            {t('common.continue')}
          </Button>
        </div>
        <TabBar />
      </main>
    );
  }

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top">
      <ScreenHeader title={t('cart.title')} />
      {!c ? null : c.lines.length === 0 ? (
        <div className="mt-16 text-center text-ink-secondary">
          <ShoppingCart size={40} strokeWidth={1.5} className="mx-auto" aria-hidden />
          <p className="mt-2 text-body">{t('cart.empty')}</p>
          <Button
            variant="secondary"
            className="mt-4"
            onClick={() => void navigate({ to: '/home' })}
          >
            {t('cart.browse')}
          </Button>
        </div>
      ) : (
        <>
          {c.unavailable.length ? (
            <p className="mt-3 rounded-card bg-gold-soft px-4 py-3 text-caption text-ink">
              {t('cart.unavailableNotice')}
            </p>
          ) : null}
          <ul className="mt-4 flex flex-col gap-cardgap">
            {c.lines.map((l) => (
              <li
                key={l.product.id}
                className="flex items-center gap-3 rounded-card bg-surface px-3 py-3 shadow-card"
              >
                <button
                  type="button"
                  onClick={() =>
                    void navigate({ to: '/products/$id', params: { id: l.product.id } })
                  }
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-button bg-primary-soft text-2xl"
                  aria-label={l.product.name}
                >
                  {emojiFor(l.product)}
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body font-bold">{l.product.name}</p>
                  <p className="text-caption text-ink-secondary">
                    {l.negotiated ? (
                      <>
                        <span className="font-bold text-primary-dark">
                          {formatFcfa(l.unitPricePerKg)}/kg
                        </span>{' '}
                        <s>{formatFcfa(l.product.pricePerKg, false)}</s>
                      </>
                    ) : (
                      <>{formatFcfa(l.product.pricePerKg)}/kg</>
                    )}{' '}
                    · {l.product.producerName}
                  </p>
                  {l.negotiated && l.negotiatedUntil ? (
                    <p className="text-caption text-primary-dark">
                      <Handshake
                        size={14}
                        strokeWidth={1.75}
                        className="mr-1 inline align-[-2px]"
                        aria-hidden
                      />
                      {t('cart.negotiated', { t: expiresIn(l.negotiatedUntil) ?? '0 min' })}
                    </p>
                  ) : null}
                  {l.capped ? (
                    <p className="text-caption text-destructive">
                      {t('cart.capped', { n: l.qtyAvailableKg })}
                    </p>
                  ) : null}
                  <div className="mt-1 flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="−"
                      className="h-8 w-8 rounded-pill bg-bg text-body"
                      onClick={() =>
                        setItem.mutate({ productId: l.product.id, qtyKg: l.qtyKg - 1 })
                      }
                    >
                      −
                    </button>
                    <span className="min-w-[48px] text-center text-body font-semibold tabular-nums">
                      {l.qtyKg} kg
                    </span>
                    <button
                      type="button"
                      aria-label="+"
                      className="h-8 w-8 rounded-pill bg-bg text-body"
                      disabled={l.qtyKg >= l.qtyAvailableKg}
                      onClick={() =>
                        setItem.mutate({ productId: l.product.id, qtyKg: l.qtyKg + 1 })
                      }
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-body font-bold">{formatFcfa(l.lineTotal, false)}</p>
                  <p className="text-caption text-ink-secondary">FCFA</p>
                  <button
                    type="button"
                    aria-label={t('common.delete')}
                    className="mt-1 text-destructive"
                    onClick={() => setItem.mutate({ productId: l.product.id, qtyKg: 0 })}
                  >
                    <X size={20} strokeWidth={1.75} aria-hidden />
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <section className="mt-5">
            <h2 className="text-body font-bold">{t('cart.mode')}</h2>
            <div className="mt-2 flex flex-col gap-2">
              <button
                type="button"
                aria-pressed={c.mode === 'delivery'}
                onClick={() => patch.mutate({ mode: 'delivery' })}
                className={`flex items-center gap-3 rounded-card border-2 bg-surface px-4 py-3 text-left ${c.mode === 'delivery' ? 'border-primary' : 'border-transparent'}`}
              >
                <Truck size={24} strokeWidth={1.75} className="text-ink-secondary" aria-hidden />
                <span className="flex-1">
                  <span className="block text-body font-bold">{t('cart.delivery')}</span>
                  <span className="block text-caption text-ink-secondary">
                    {c.deliveryDelay}
                    {deliveryPrice(c, t) ? ` · ${deliveryPrice(c, t)}` : ''}
                  </span>
                </span>
                {c.mode === 'delivery' ? (
                  <Check size={20} strokeWidth={2.25} className="text-primary" aria-hidden />
                ) : null}
              </button>
              {c.mode === 'delivery' ? (
                <div className="ml-4 flex items-center gap-3 rounded-card bg-surface px-4 py-3">
                  {c.address ? (
                    <>
                      <AddressTypeIcon type={c.address.type} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-body font-semibold">{c.address.label}</span>
                        <span className="block truncate text-caption text-ink-secondary">
                          {c.address.line}
                        </span>
                      </span>
                    </>
                  ) : (
                    <span className="flex-1 text-caption text-destructive">
                      {t('cart.noAddress')}
                    </span>
                  )}
                  <button
                    type="button"
                    className="text-caption font-bold text-primary"
                    onClick={() =>
                      void navigate({ to: '/addresses', search: { pick: '1' } as never })
                    }
                  >
                    {c.address ? t('common.change') : t('cart.addAddress')}
                  </button>
                </div>
              ) : null}
              {c.mode === 'delivery' && c.delivery ? <DeliveryNotice c={c} /> : null}
              <button
                type="button"
                aria-pressed={c.mode === 'pickup'}
                onClick={() => patch.mutate({ mode: 'pickup' })}
                className={`flex items-center gap-3 rounded-card border-2 bg-surface px-4 py-3 text-left ${c.mode === 'pickup' ? 'border-primary' : 'border-transparent'}`}
              >
                <Store size={24} strokeWidth={1.75} className="text-ink-secondary" aria-hidden />
                <span className="flex-1">
                  <span className="block text-body font-bold">{t('cart.pickup')}</span>
                  <span className="block text-caption text-ink-secondary">
                    {t('cart.free')} · {c.pickupDelay}
                  </span>
                </span>
                {c.mode === 'pickup' ? (
                  <Check size={20} strokeWidth={2.25} className="text-primary" aria-hidden />
                ) : null}
              </button>
              {c.mode === 'pickup' ? (
                <div className="ml-4 flex items-center gap-3 rounded-card bg-surface px-4 py-3">
                  <Store size={20} strokeWidth={1.75} className="text-ink-secondary" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block text-body font-semibold">
                      {c.kiosk?.name ?? t('cart.noKiosk')}
                    </span>
                    {c.kiosk ? (
                      <span className="block truncate text-caption text-ink-secondary">
                        {c.kiosk.address}
                      </span>
                    ) : null}
                  </span>
                  <button
                    type="button"
                    className="text-caption font-bold text-primary"
                    onClick={() => setPickKiosk(true)}
                  >
                    {c.kiosk ? t('common.change') : t('cart.chooseKioskShort')}
                  </button>
                </div>
              ) : null}
            </div>
          </section>

          <section className="mt-5 rounded-card bg-surface px-4 py-3 shadow-card">
            <div className="flex justify-between text-body">
              <span>{t('cart.subtotal')}</span>
              <span>{formatFcfa(c.summary.subtotal)}</span>
            </div>
            <div className="mt-1 flex justify-between text-body">
              <span>
                {c.delivery?.zoneName
                  ? t('cart.deliveryFeeZone', { zone: c.delivery.zoneName })
                  : t('cart.deliveryFee')}
              </span>
              <span>{c.mode === 'pickup' ? t('cart.free') : (deliveryPrice(c, t) ?? '—')}</span>
            </div>
            {hasFixedFee(c) ? (
              <p className="text-right text-caption text-ink-secondary">
                {t('cart.upToKg', { kg: c.delivery!.maxKg })}
              </p>
            ) : null}
            <div className="mt-2 flex justify-between border-t border-black/5 pt-2 text-title2">
              <span>{t('cart.total')}</span>
              <span>{formatFcfa(c.summary.total)}</span>
            </div>
          </section>

          <div className="mt-4 pb-4">
            <Button
              icon="›"
              disabled={
                (c.mode === 'delivery' && !c.address) ||
                (c.mode === 'delivery' &&
                  (c.delivery?.status === 'not_served' ||
                    c.delivery?.status === 'address_incomplete')) ||
                (c.mode === 'pickup' && !c.kiosk) ||
                c.summary.total === 0
              }
              onClick={() => void navigate({ to: '/checkout' })}
            >
              {t('cart.pay', { total: formatFcfa(c.summary.total) })}
            </Button>
          </div>
        </>
      )}
      <KioskPicker
        open={pickKiosk}
        selectedId={c?.kiosk?.id ?? null}
        onSelect={(k) => {
          patch.mutate({ mode: 'pickup', kioskId: k.id });
          setPickKiosk(false);
        }}
        onClose={() => setPickKiosk(false)}
      />
      <TabBar />
    </main>
  );
}

const hasFixedFee = (c: CartDto) =>
  c.mode === 'delivery' && (c.delivery?.status === 'zone' || c.delivery?.status === 'franchise');

/** Prix affiché de la livraison : frais de la zone avec astérisque (jusqu'au plafond), ou « À convenir ». */
function deliveryPrice(c: CartDto, t: TFunction): string | null {
  if (!c.delivery) return null;
  if (c.delivery.status === 'over_weight') return t('cart.toAgree');
  if (hasFixedFee(c))
    return c.delivery.feeFcfa ? `${formatFcfa(c.delivery.feeFcfa)}*` : `${t('cart.free')}*`;
  return null;
}

/** Message sous l'adresse : franchisé, plus de 20 kg, hors zone ou adresse à compléter. */
function DeliveryNotice({ c }: { c: CartDto }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const d = c.delivery!;
  if (d.status === 'zone') return null;
  const warn = d.status === 'not_served' || d.status === 'address_incomplete';
  return (
    <div
      role={warn ? 'alert' : 'note'}
      className={`ml-4 flex items-center gap-3 rounded-card px-4 py-3 text-caption ${warn ? 'bg-destructive-soft text-destructive' : 'bg-surface text-ink-secondary'}`}
    >
      <span className="flex-1">
        {d.status === 'franchise'
          ? t('cart.franchiseDelivery')
          : d.status === 'over_weight'
            ? t('cart.overWeight', { kg: d.maxKg })
            : d.status === 'not_served'
              ? t('cart.notServed')
              : t('cart.addressIncomplete')}
      </span>
      {d.status === 'address_incomplete' && c.address ? (
        <button
          type="button"
          className="font-bold text-primary"
          onClick={() =>
            void navigate({
              to: '/addresses/$id',
              params: { id: c.address!.id },
              search: { pick: '1' } as never,
            })
          }
        >
          {t('cart.completeAddress')}
        </button>
      ) : null}
    </div>
  );
}
