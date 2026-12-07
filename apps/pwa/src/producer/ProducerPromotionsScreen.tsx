import { formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ProducerTabBar } from '../components/ProducerTabBar.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { emojiFor } from '../lib/catalog-api.js';
import { getMyProducts, photoSrc, type MyProduct } from '../lib/producer-api.js';
import { daysLeft, discountBadge } from '../lib/promo.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

/** Rubrique « Promotions » du tableau de bord : invendus bradés en cours, et produits à brader. */
export function ProducerPromotionsScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ['producer', 'products'], queryFn: getMyProducts });
  const active = q.data?.active ?? [];
  const inPromo = active.filter((p) => p.promo);
  const others = active.filter((p) => !p.promo);
  const open = (p: MyProduct) =>
    void navigate({ to: '/producer/products/$id/promotion', params: { id: p.id } });

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top">
      <ScreenHeader title={t('ppromo.listTitle')} onBack={() => void navigate({ to: '/home' })} />
      {q.data && inPromo.length === 0 ? (
        <section className="mt-4 rounded-card bg-surface px-4 py-4 text-center shadow-card">
          <p className="text-body text-ink-secondary">{t('ppromo.listEmpty')}</p>
        </section>
      ) : (
        <ul className="mt-4 flex flex-col gap-cardgap">
          {inPromo.map((p) => {
            const promo = p.promo!;
            const left = daysLeft(promo.until);
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => open(p)}
                  className="flex w-full items-center gap-3 rounded-card bg-surface px-3 py-3 text-left shadow-card"
                >
                  <Thumb p={p} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-bold">{p.name}</span>
                    <span className="block text-caption">
                      <strong>{formatFcfa(promo.pricePerKg)}/kg</strong>{' '}
                      <s className="text-ink-secondary">{formatFcfa(promo.regularPricePerKg)}</s>
                    </span>
                    <span className="block text-caption text-ink-secondary">
                      {left <= 1 ? t('ppromo.lastDay') : t('ppromo.endsIn', { count: left })}
                    </span>
                  </span>
                  <span className="rounded-pill bg-destructive px-2.5 py-1 text-badge text-white">
                    {discountBadge(promo.discountPct)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {others.length ? (
        <section className="mt-6 pb-4">
          <h2 className="text-body font-bold">{t('pproducts.promote')}</h2>
          <ul className="mt-3 flex flex-col gap-cardgap">
            {others.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => open(p)}
                  className="flex w-full items-center gap-3 rounded-card bg-surface px-3 py-3 text-left shadow-card"
                >
                  <Thumb p={p} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-bold">{p.name}</span>
                    <span className="block text-caption text-ink-secondary">
                      {p.quantityKg.toLocaleString('fr-FR')} kg · {formatFcfa(p.pricePerKg)}/kg
                    </span>
                  </span>
                  <span className="text-ink-secondary" aria-hidden>
                    ›
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : q.data && active.length === 0 ? (
        <div className="mt-6 pb-4">
          <Button variant="secondary" onClick={() => void navigate({ to: '/producer/products' })}>
            {t('ppromo.listCta')}
          </Button>
        </div>
      ) : null}
      <ProducerTabBar />
    </main>
  );
}

function Thumb({ p }: { p: MyProduct }) {
  return (
    <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-button bg-primary-soft text-3xl">
      {p.photoUrls[0] ? (
        <img src={photoSrc(p.photoUrls[0])} alt="" className="h-full w-full object-cover" />
      ) : (
        emojiFor(p)
      )}
    </span>
  );
}
