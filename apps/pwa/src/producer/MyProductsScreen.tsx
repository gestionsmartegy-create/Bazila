import { formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  Archive,
  Bell,
  Camera,
  Coins,
  MessageSquare,
  Pause,
  Pencil,
  Play,
  Plus,
  Scale,
  Sprout,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ProducerTabBar } from '../components/ProducerTabBar.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { emojiFor } from '../lib/catalog-api.js';
import {
  archiveProduct,
  getMyProducts,
  pauseProduct,
  photoSrc,
  publishProduct,
  republishProduct,
  type MyProduct,
} from '../lib/producer-api.js';
import { discountBadge } from '../lib/promo.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

type Tab = 'active' | 'drafts' | 'archived';

/** US-PROD-002 (état vide) et US-PROD-003 (produits, brouillons, archives). */
export function MyProductsScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['producer', 'products'], queryFn: getMyProducts });
  const [tab, setTab] = useState<Tab>('active');
  const [menu, setMenu] = useState<MyProduct | null>(null);
  const inv = () => {
    void qc.invalidateQueries({ queryKey: ['producer'] });
    void qc.invalidateQueries({ queryKey: ['catalog-pages'] });
  };
  const act = useMutation({
    mutationFn: async ({
      action,
      id,
    }: {
      action: 'pause' | 'publish' | 'archive' | 'republish';
      id: string;
    }) =>
      action === 'pause'
        ? pauseProduct(id)
        : action === 'publish'
          ? publishProduct(id)
          : action === 'archive'
            ? archiveProduct(id)
            : republishProduct(id),
    onSuccess: (p, v) => {
      inv();
      setMenu(null);
      if (v.action === 'republish')
        void navigate({ to: '/producer/products/$id/quantity', params: { id: p.id } });
      else toast(t(`pproducts.toast.${v.action}`));
    },
  });
  const d = q.data;
  const total = d ? d.active.length + d.drafts.length + d.archived.length : null;

  if (d && total === 0) {
    return (
      <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top">
        <ScreenHeader title={t('pproducts.title')} />
        <section className="mt-8 flex flex-col items-center text-center">
          <div
            className="flex h-24 w-24 items-center justify-center rounded-pill bg-primary-soft text-primary"
            aria-hidden
          >
            <Sprout size={40} strokeWidth={1.5} />
          </div>
          <h2 className="mt-5 text-title1">{t('pempty.title')}</h2>
          <p className="mt-2 text-body text-ink-secondary">{t('pempty.subtitle')}</p>
        </section>
        <section className="mt-6 rounded-card bg-bg px-4 py-4">
          <h3 className="text-body font-bold">{t('pempty.how')}</h3>
          <ol className="mt-3 flex flex-col gap-3">
            {[Camera, Scale, MessageSquare, Coins].map((Icon, i) => (
              <li key={i} className="flex items-center gap-3">
                <span
                  className="flex h-10 w-10 items-center justify-center rounded-pill bg-surface text-ink-secondary"
                  aria-hidden
                >
                  <Icon size={20} strokeWidth={1.75} />
                </span>
                <span className="text-body">{t(`pempty.step${i + 1}`)}</span>
              </li>
            ))}
          </ol>
        </section>
        <div className="mt-auto pb-4 pt-5">
          <Button
            icon={<Plus size={18} strokeWidth={2} />}
            onClick={() => void navigate({ to: '/producer/products/new' })}
          >
            {t('pempty.cta')}
          </Button>
        </div>
        <ProducerTabBar />
      </main>
    );
  }

  const items = d ? d[tab] : [];
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top">
      <ScreenHeader
        title={t('pproducts.title')}
        right={
          <button
            type="button"
            aria-label={t('pdash.sell')}
            onClick={() => void navigate({ to: '/producer/products/new' })}
            className="flex h-iconbtn w-iconbtn items-center justify-center rounded-pill bg-primary text-white"
          >
            <Plus size={20} strokeWidth={2} aria-hidden />
          </button>
        }
      />
      <div className="mt-4 flex gap-2">
        {(['active', 'drafts', 'archived'] as Tab[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={tab === k}
            onClick={() => setTab(k)}
            className={`flex-1 rounded-pill px-3 py-2 text-caption font-bold ${tab === k ? 'bg-ink text-white' : 'bg-surface text-ink shadow-card'}`}
          >
            {t(`pproducts.tabs.${k}`)}{' '}
            <span className={tab === k ? 'text-white/70' : 'text-ink-secondary'}>
              {d?.[k].length ?? 0}
            </span>
          </button>
        ))}
      </div>
      {items.length === 0 ? (
        <p className="mt-10 text-center text-body text-ink-secondary">
          {t(`pproducts.empty.${tab}`)}
        </p>
      ) : (
        <ul className="mt-4 flex flex-col gap-cardgap pb-4">
          {items.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() =>
                  p.status === 'draft'
                    ? void navigate({
                        to: p.photoUrls.length
                          ? '/producer/products/$id/quantity'
                          : '/producer/products/$id/photo',
                        params: { id: p.id },
                      })
                    : p.status === 'archived'
                      ? act.mutate({ action: 'republish', id: p.id })
                      : setMenu(p)
                }
                className="flex w-full items-center gap-3 rounded-card bg-surface px-3 py-3 text-left shadow-card"
              >
                <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-button bg-primary-soft text-3xl">
                  {p.photoUrls[0] ? (
                    <img
                      src={photoSrc(p.photoUrls[0])}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    emojiFor(p)
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-bold">{p.name}</span>
                  {p.status === 'draft' ? (
                    <>
                      <span className="block text-caption text-ink-secondary">
                        {t('pproducts.draftProgress', { n: p.completeness })}
                      </span>
                      <span className="mt-1 block h-1.5 w-full rounded-pill bg-bg">
                        <span
                          className="block h-1.5 rounded-pill bg-gold"
                          style={{ width: `${p.completeness}%` }}
                        />
                      </span>
                    </>
                  ) : (
                    <span className="block text-caption text-ink-secondary">
                      {p.quantityKg >= 1000
                        ? `${(p.quantityKg / 1000).toLocaleString('fr-FR')} t`
                        : `${p.quantityKg} kg`}{' '}
                      ·{' '}
                      {p.promo ? (
                        <>
                          <strong className="text-ink">{formatFcfa(p.promo.pricePerKg)}/kg</strong>{' '}
                          <s>{formatFcfa(p.pricePerKg)}</s>{' '}
                          <span className="rounded-pill bg-destructive px-1.5 py-0.5 text-[11px] font-bold text-white">
                            {discountBadge(p.promo.discountPct)}
                          </span>
                        </>
                      ) : (
                        `${formatFcfa(p.pricePerKg)}/kg`
                      )}
                    </span>
                  )}
                </span>
                {p.status === 'active' ? (
                  p.offersCount ? (
                    <span className="flex items-center gap-1 rounded-pill bg-gold-soft px-2.5 py-1 text-badge text-ink">
                      <Bell size={14} strokeWidth={1.75} aria-hidden />{' '}
                      {t('pproducts.offers', { n: p.offersCount })}
                    </span>
                  ) : (
                    <span className="text-caption text-ink-secondary">
                      {t('pproducts.waitingOffers')}
                    </span>
                  )
                ) : p.status === 'paused' ? (
                  <span className="rounded-pill bg-bg px-2.5 py-1 text-badge text-ink-secondary">
                    {t('pproducts.paused')}
                  </span>
                ) : p.status === 'archived' ? (
                  <span className="text-caption font-bold text-primary">
                    {t('pproducts.republish')}
                  </span>
                ) : (
                  <span className="text-ink-secondary" aria-hidden>
                    ›
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      {menu ? (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/40"
          role="presentation"
          onClick={() => setMenu(null)}
        >
          <section
            role="dialog"
            aria-modal="true"
            className="w-full rounded-t-[28px] bg-surface px-page pt-5 safe-bottom"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1.5 w-12 rounded-pill bg-black/15" aria-hidden />
            <h2 className="text-title2">{menu.name}</h2>
            <p className="text-caption text-ink-secondary">
              {menu.quantityKg} kg · {formatFcfa(menu.pricePerKg)}/kg
            </p>
            <div className="mt-4 flex flex-col gap-2 pb-4">
              <Button
                variant="secondary"
                icon={<Pencil size={18} strokeWidth={2} />}
                onClick={() =>
                  void navigate({ to: '/producer/products/$id/quantity', params: { id: menu.id } })
                }
              >
                {t('pproducts.edit')}
              </Button>
              {menu.status === 'active' ? (
                <Button
                  onClick={() =>
                    void navigate({
                      to: '/producer/products/$id/promotion',
                      params: { id: menu.id },
                    })
                  }
                >
                  {menu.promo ? t('pproducts.seePromo') : t('pproducts.promote')}
                </Button>
              ) : null}
              {menu.status === 'active' ? (
                <Button
                  variant="secondary"
                  icon={<Pause size={18} strokeWidth={2} />}
                  onClick={() => act.mutate({ action: 'pause', id: menu.id })}
                >
                  {t('pproducts.pause')}
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  icon={<Play size={18} strokeWidth={2} />}
                  onClick={() => act.mutate({ action: 'publish', id: menu.id })}
                >
                  {t('pproducts.resume')}
                </Button>
              )}
              <Button
                variant="destructive"
                icon={<Archive size={18} strokeWidth={2} />}
                onClick={() => act.mutate({ action: 'archive', id: menu.id })}
              >
                {t('pproducts.archive')}
              </Button>
            </div>
          </section>
        </div>
      ) : null}
      {tab === 'archived' && items.length ? (
        <p className="pb-4 text-center text-caption text-ink-secondary">
          {t('pproducts.archivedHint')}
        </p>
      ) : null}
      <ProducerTabBar />
    </main>
  );
}
