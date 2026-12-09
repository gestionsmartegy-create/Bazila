import { formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Bell, TrendingDown, TrendingUp, TriangleAlert, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { Toggle } from '../components/Toggle.js';
import { ApiError } from '../lib/api.js';
import { emojiFor } from '../lib/catalog-api.js';
import {
  createAlert,
  deleteAlert,
  getAlerts,
  getMarket,
  toggleAlert,
  updatedLabel,
  type MarketPriceDto,
} from '../lib/market-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { setFilters, useFilters } from '../catalog/filters-store.js';

const STEP = 10;

/** US-PROD-013 (et US-FRA-005) · Prix du marché du jour + alertes de prix personnelles. */
export function MarketScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const market = useQuery({ queryKey: ['market'], queryFn: getMarket });
  const alerts = useQuery({ queryKey: ['market', 'alerts'], queryFn: getAlerts });
  const [picked, setPicked] = useState<string | null>(null);
  const [threshold, setThreshold] = useState<number | null>(null);
  const items = market.data?.items ?? [];
  const current = items.find((i) => i.searchName === picked) ?? items[0];
  const currentName = current?.searchName;
  const currentPrice = current?.pricePerKg;
  useEffect(() => {
    if (currentName && picked === null) setPicked(currentName);
  }, [currentName, picked]);
  useEffect(() => {
    if (currentPrice !== undefined) setThreshold(Math.ceil((currentPrice * 1.05) / STEP) * STEP);
  }, [currentName, currentPrice]);
  const inv = () => void qc.invalidateQueries({ queryKey: ['market', 'alerts'] });
  const create = useMutation({
    mutationFn: () =>
      createAlert({ searchName: current!.searchName, thresholdPricePerKg: threshold! }),
    onSuccess: () => {
      inv();
      toast(t('market.alertOn'));
    },
    onError: (e) =>
      toast(e instanceof ApiError ? t('market.alertError') : t('phone.errors.network')),
  });
  const toggle = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => toggleAlert(id, active),
    onSuccess: inv,
  });
  const remove = useMutation({ mutationFn: deleteAlert, onSuccess: inv });
  const h = market.data?.headline;
  const over = market.data?.oversupply;
  const filters = useFilters();
  const openCatalog = (name: string) => {
    setFilters({ ...filters, q: name });
    void navigate({ to: '/search' });
  };
  const trend = (pct: number) =>
    pct > 0
      ? { sym: '↑', cls: 'text-primary' }
      : pct < 0
        ? { sym: '↓', cls: 'text-destructive' }
        : { sym: '→', cls: 'text-ink-secondary' };

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <ScreenHeader
        title={t('market.title')}
        onBack={() => (history.length > 1 ? history.back() : void navigate({ to: '/home' }))}
      />

      {h ? (
        <section className="mt-4 flex items-start gap-3 rounded-card bg-primary-soft px-4 py-3">
          {h.trendPct >= 0 ? (
            <TrendingUp
              size={20}
              strokeWidth={1.75}
              className="mt-0.5 shrink-0 text-primary"
              aria-hidden
            />
          ) : (
            <TrendingDown
              size={20}
              strokeWidth={1.75}
              className="mt-0.5 shrink-0 text-primary"
              aria-hidden
            />
          )}
          <div>
            <p className="text-body font-bold">
              {t(h.trendPct >= 0 ? 'market.headlineUp' : 'market.headlineDown', {
                name: h.productName.toLowerCase(),
              })}
            </p>
            <p className="text-caption text-ink-secondary">
              {t('market.avgToday')}{' '}
              <strong className="text-primary-dark">{formatFcfa(h.pricePerKg)}/kg</strong> (
              {h.trendPct >= 0 ? '+' : ''}
              {h.trendPct}%)
            </p>
          </div>
        </section>
      ) : null}

      {over ? (
        <section
          className="mt-3 flex items-start gap-3 rounded-card border border-gold/40 bg-gold-soft px-4 py-3"
          role="status"
        >
          <TriangleAlert
            size={20}
            strokeWidth={1.75}
            className="mt-0.5 shrink-0 text-gold"
            aria-hidden
          />
          <div>
            <p className="text-body font-bold">{t('market.oversupplyTitle')}</p>
            <p className="text-caption text-ink-secondary">
              {t('market.oversupplyBody', {
                name: over.productName.toLowerCase(),
                place: over.region ?? 'Sénégal',
                kg: over.totalKg.toLocaleString('fr-FR'),
              })}
            </p>
          </div>
        </section>
      ) : null}
      <section className="mt-4 shrink-0 overflow-hidden rounded-card shadow-card">
        <div className="grid grid-cols-[1.25fr_1fr_0.75fr] bg-ink px-4 py-2.5 text-caption font-semibold text-white">
          <span>{t('market.product')}</span>
          <span className="text-right">{t('market.avgPrice')}</span>
          <span className="text-right">{t('market.trend')}</span>
        </div>
        <ul>
          {items.map((m, i) => {
            const tr = trend(m.trendPct);
            return (
              <li key={m.searchName} className={i % 2 ? 'bg-bg' : 'bg-surface'}>
                <button
                  type="button"
                  onClick={() => openCatalog(m.productName)}
                  className="grid w-full grid-cols-[1.25fr_1fr_0.75fr] items-center px-4 py-3 text-left"
                  aria-label={t('market.openCatalog', { name: m.productName })}
                >
                  <span className="flex items-center gap-2 text-body font-semibold">
                    <span aria-hidden>
                      {emojiFor({ name: m.productName, category: m.category })}
                    </span>
                    <span className="truncate">{m.productName}</span>
                    {m.followed ? (
                      <span
                        className="text-caption text-gold"
                        title={t('market.mine')}
                        aria-label={t('market.mine')}
                      >
                        ★
                      </span>
                    ) : null}
                  </span>
                  <span className="text-right text-body font-bold tabular-nums">
                    {formatFcfa(m.pricePerKg)}/kg
                  </span>
                  <span
                    className={`whitespace-nowrap text-right text-body font-bold tabular-nums ${tr.cls}`}
                  >
                    {tr.sym} {m.trendPct > 0 ? '+' : ''}
                    {m.trendPct}%
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      {market.data?.updatedAt ? (
        <p className="mt-3 text-center text-caption text-ink-secondary">
          {t('market.updated', { when: updatedLabel(market.data.updatedAt) })} ·{' '}
          {t('market.source')} {market.data.source}
        </p>
      ) : null}

      <section className="mt-5 rounded-card border border-black/5 bg-surface p-4 shadow-card">
        <h2 className="flex items-center gap-2 text-body font-bold">
          <Bell size={16} strokeWidth={1.75} aria-hidden /> {t('market.createAlert')}
        </h2>
        <div
          className="mt-3 flex flex-wrap gap-2"
          role="radiogroup"
          aria-label={t('market.product')}
        >
          {items.slice(0, 6).map((m: MarketPriceDto) => (
            <button
              key={m.searchName}
              type="button"
              role="radio"
              aria-checked={current?.searchName === m.searchName}
              onClick={() => setPicked(m.searchName)}
              className={`rounded-pill px-3 py-1.5 text-caption font-semibold ${current?.searchName === m.searchName ? 'bg-primary text-white' : 'bg-bg text-ink'}`}
            >
              {emojiFor({ name: m.productName, category: m.category })} {m.productName}
            </button>
          ))}
        </div>
        <p className="mt-3 text-caption text-ink-secondary">{t('market.alertIf')}</p>
        <div
          className="mt-1 flex items-center gap-2"
          role="group"
          aria-label={t('market.threshold')}
        >
          <button
            type="button"
            aria-label="−"
            className="h-12 w-12 rounded-button bg-bg text-title2"
            onClick={() => setThreshold((v) => Math.max(STEP, (v ?? STEP) - STEP))}
          >
            −
          </button>
          <span className="flex-1 rounded-button bg-bg py-3 text-center text-body font-bold tabular-nums">
            {formatFcfa(threshold ?? 0)}/kg
          </span>
          <button
            type="button"
            aria-label="+"
            className="h-12 w-12 rounded-button bg-primary-soft text-title2 text-primary-dark"
            onClick={() => setThreshold((v) => (v ?? 0) + STEP)}
          >
            +
          </button>
        </div>
        <Button
          className="mt-3"
          icon={<Bell size={18} strokeWidth={2} />}
          loading={create.isPending}
          disabled={!current || !threshold}
          onClick={() => create.mutate()}
        >
          {t('market.activate')}
        </Button>
      </section>

      {alerts.data?.length ? (
        <section className="mt-5 pb-4">
          <h2 className="text-caption font-bold uppercase tracking-wide text-ink-secondary">
            {t('market.myAlerts')}
          </h2>
          <ul className="mt-2 flex flex-col gap-cardgap">
            {alerts.data.map((a) => (
              <li
                key={a.id}
                className={`flex items-center gap-3 rounded-card bg-bg px-4 py-3 ${a.triggered && a.active ? 'ring-2 ring-gold' : ''}`}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-body font-semibold">
                    {a.productName} · {t('market.above', { p: formatFcfa(a.thresholdPricePerKg) })}
                  </p>
                  <p className="text-caption text-ink-secondary">
                    {a.triggered && a.active ? (
                      <span className="flex items-center gap-1">
                        <Bell size={14} strokeWidth={1.75} aria-hidden />{' '}
                        {t('market.triggered', { p: formatFcfa(a.currentPricePerKg ?? 0) })}
                      </span>
                    ) : a.active ? (
                      t('market.watching', { p: formatFcfa(a.currentPricePerKg ?? 0) })
                    ) : (
                      t('market.paused')
                    )}
                  </p>
                </div>
                <Toggle
                  checked={a.active}
                  onChange={(v) => toggle.mutate({ id: a.id, active: v })}
                  label={t('market.toggle', { name: a.productName })}
                />
                <button
                  type="button"
                  aria-label={t('market.delete', { name: a.productName })}
                  className="text-ink-secondary"
                  onClick={() => remove.mutate(a.id)}
                >
                  <X size={18} strokeWidth={1.75} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <div className="pb-4" />
      )}
    </main>
  );
}
