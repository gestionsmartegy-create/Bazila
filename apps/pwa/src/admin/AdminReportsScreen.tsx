import { formatFcfa } from '@bazila/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AdminTabBar } from '../components/AdminTabBar.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { downloadCsv, getAnalytics, type Analytics } from '../lib/admin-api.js';
import { REGION_LABEL } from '../lib/catalog-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

const Change = ({ v, suffix = '%' }: { v: number | null; suffix?: string }) =>
  v === null ? (
    <span className="text-caption text-ink-secondary">—</span>
  ) : (
    <span className={`text-caption font-bold ${v >= 0 ? 'text-primary' : 'text-destructive'}`}>
      {v >= 0 ? '+' : ''}
      {v}
      {suffix}
    </span>
  );

/** US-ADM-002 · Analyses : GMV sur 7 j / 30 j / 1 an, indicateurs, top régions, export CSV. */
export function AdminReportsScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const [period, setPeriod] = useState<Analytics['period']>('30d');
  const q = useQuery({
    queryKey: ['admin', 'analytics', period],
    queryFn: () => getAnalytics(period),
    staleTime: 0,
  });
  const d = q.data;
  const max = Math.max(1, ...(d?.gmv.series.map((s) => s.gmvFcfa) ?? [1]));
  const maxRegion = Math.max(1, ...(d?.topRegions.map((r) => r.amountFcfa) ?? [1]));
  const indicators = [
    ['activeProducers', '👨🏾‍🌾', t('areports.activeProducers')],
    ['activeBuyers', '🛒', t('areports.activeBuyers')],
    ['kiosks', '🏪', t('areports.kiosks')],
    ['disputeRatePct', '⚖️', t('areports.disputeRate')],
  ] as const;
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top">
      <ScreenHeader title={t('areports.title')} />
      <div
        className="mt-3 grid grid-cols-3 rounded-card bg-surface p-1 shadow-card"
        role="radiogroup"
        aria-label={t('areports.period')}
      >
        {(['7d', '30d', '1y'] as const).map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={period === p}
            onClick={() => setPeriod(p)}
            className={`rounded-button py-2 text-caption font-bold ${period === p ? 'bg-bg text-ink shadow-card' : 'text-ink-secondary'}`}
          >
            {t(`areports.p.${p}`)}
          </button>
        ))}
      </div>

      <section className="mt-3 rounded-card bg-surface p-4 shadow-card">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-caption text-ink-secondary">{t('areports.gmv')}</p>
            <p className="text-title1 tabular-nums">{formatFcfa(d?.gmv.totalFcfa ?? 0)}</p>
            <p className="text-caption">
              <Change v={d?.gmv.changePct ?? null} />{' '}
              <span className="text-ink-secondary">{t('areports.vsPrev')}</span> ·{' '}
              {t('areports.orders', { n: d?.orders ?? 0 })}
            </p>
          </div>
          <button
            type="button"
            className="rounded-pill bg-bg px-3 py-1.5 text-caption font-bold text-primary"
            onClick={() =>
              d &&
              downloadCsv(`bazila-gmv-${period}.csv`, [
                [t('areports.csvLabel'), t('areports.csvGmv'), t('areports.csvOrders')],
                ...d.gmv.series.map((s) => [s.label, s.gmvFcfa, s.orders]),
              ])
            }
          >
            ⬇ CSV
          </button>
        </div>
        <div
          className="mt-4 flex h-28 items-end gap-[2px]"
          role="img"
          aria-label={t('areports.gmv')}
        >
          {(d?.gmv.series ?? []).map((s, i) => (
            <div
              key={i}
              className="flex flex-1 flex-col items-center justify-end"
              title={`${s.label} · ${formatFcfa(s.gmvFcfa)} · ${s.orders} cmd`}
            >
              <div
                className={`w-full rounded-t ${i === (d?.gmv.series.length ?? 1) - 1 ? 'bg-primary' : 'bg-primary/50'}`}
                style={{ height: `${Math.max(2, Math.round((s.gmvFcfa / max) * 100))}px` }}
              />
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-ink-secondary">
          <span>{d?.gmv.series[0]?.label}</span>
          <span>{d?.gmv.series.at(-1)?.label}</span>
        </div>
      </section>

      <div className="mt-3 grid grid-cols-2 gap-cardgap">
        {indicators.map(([k, icon, label]) => (
          <div key={k} className="rounded-card bg-surface px-4 py-3 shadow-card">
            <span className="text-xl" aria-hidden>
              {icon}
            </span>
            <p className="mt-1 text-title1 leading-none tabular-nums">
              {d
                ? k === 'disputeRatePct'
                  ? `${d.indicators[k].value} %`
                  : d.indicators[k].value
                : '—'}
            </p>
            <p className="mt-1 text-caption text-ink-secondary">{label}</p>
            <Change
              v={d?.indicators[k].changePct ?? null}
              suffix={k === 'disputeRatePct' ? ' pt' : '%'}
            />
          </div>
        ))}
      </div>

      <section className="mt-3 rounded-card bg-surface p-4 shadow-card">
        <div className="flex items-center justify-between">
          <h2 className="text-body font-bold">{t('areports.topRegions')}</h2>
          <button
            type="button"
            className="rounded-pill bg-bg px-3 py-1.5 text-caption font-bold text-primary"
            onClick={() =>
              d &&
              downloadCsv(`bazila-regions-${period}.csv`, [
                [t('areports.csvRegion'), t('areports.csvGmv')],
                ...d.topRegions.map((r) => [REGION_LABEL[r.region] ?? r.region, r.amountFcfa]),
              ])
            }
          >
            ⬇ CSV
          </button>
        </div>
        {d && d.topRegions.length === 0 ? (
          <p className="mt-2 text-caption text-ink-secondary">{t('areports.noData')}</p>
        ) : null}
        <ul className="mt-3 flex flex-col gap-2">
          {(d?.topRegions ?? []).map((r) => (
            <li key={r.region}>
              <div className="flex justify-between text-caption">
                <span className="font-semibold">{REGION_LABEL[r.region] ?? r.region}</span>
                <span className="tabular-nums">{formatFcfa(r.amountFcfa)}</span>
              </div>
              <div className="mt-1 h-2 w-full overflow-hidden rounded-pill bg-bg">
                <div
                  className="h-full rounded-pill bg-primary"
                  style={{ width: `${Math.round((r.amountFcfa / maxRegion) * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      </section>
      <p className="mt-3 pb-4 text-center text-caption text-ink-secondary">
        {t('areports.activeDef')}
      </p>
      <AdminTabBar />
    </main>
  );
}
