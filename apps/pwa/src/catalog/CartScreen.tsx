import { formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { TabBar } from '../components/TabBar.js';
import { toast } from '../components/Toast.js';
import { CATEGORY_EMOJI } from '../lib/catalog-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { cartTotal, setCartQty, useCart } from './cart-store.js';

/** Panier local minimal : lignes, quantités, total. Mode de réception et paiement arrivent avec US-ACH-005/007. */
export function CartScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const lines = useCart();
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top">
      <ScreenHeader title={t('cart.title')} />
      {lines.length === 0 ? (
        <div className="mt-16 text-center text-ink-secondary">
          <p className="text-4xl" aria-hidden>
            🛒
          </p>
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
          <ul className="mt-4 flex flex-col gap-cardgap">
            {lines.map((l) => (
              <li
                key={l.productId}
                className="flex items-center gap-3 rounded-card bg-surface px-3 py-3 shadow-card"
              >
                <span
                  className="flex h-12 w-12 items-center justify-center rounded-button bg-primary-soft text-2xl"
                  aria-hidden
                >
                  {CATEGORY_EMOJI[l.category]}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body font-bold">{l.name}</p>
                  <p className="text-caption text-ink-secondary">{formatFcfa(l.pricePerKg)}/kg</p>
                  <div className="mt-1 flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="−"
                      className="h-8 w-8 rounded-pill bg-bg text-body"
                      onClick={() => setCartQty(l.productId, l.qtyKg - 1)}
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
                      onClick={() => setCartQty(l.productId, l.qtyKg + 1)}
                      disabled={l.qtyKg >= l.maxKg}
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-body font-bold">{formatFcfa(l.qtyKg * l.pricePerKg, false)}</p>
                  <p className="text-caption text-ink-secondary">FCFA</p>
                  <button
                    type="button"
                    aria-label={t('common.delete')}
                    className="mt-1 text-destructive"
                    onClick={() => setCartQty(l.productId, 0)}
                  >
                    ✕
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-4 rounded-card bg-surface px-4 py-3 shadow-card">
            <div className="flex justify-between text-body">
              <span>{t('cart.subtotal')}</span>
              <span className="font-bold">{formatFcfa(cartTotal(lines))}</span>
            </div>
            <p className="mt-1 text-caption text-ink-secondary">{t('cart.next')}</p>
          </div>
          <div className="mt-4 pb-4">
            <Button icon="›" onClick={() => toast(t('cart.checkoutSoon'))}>
              {t('cart.pay', { total: formatFcfa(cartTotal(lines)) })}
            </Button>
          </div>
        </>
      )}
      <TabBar />
    </main>
  );
}
