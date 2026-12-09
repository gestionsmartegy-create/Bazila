import { Coins, Package, Share2, Star, Users, type LucideIcon } from 'lucide-react';
import { formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FranchiseTabBar } from '../components/FranchiseTabBar.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { emojiFor } from '../lib/catalog-api.js';
import { getReport, isoDay } from '../lib/kiosk-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

/** US-FRA-004 · Rapport du jour : 4 KPI, top 3, commission, navigation jour par jour, partage. */
export function FranchiseReportScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const [day, setDay] = useState(() => new Date());
  const date = isoDay(day);
  const q = useQuery({
    queryKey: ['franchise', 'report', date],
    queryFn: () => getReport(date),
    staleTime: 0,
  });
  const r = q.data;
  const shift = (n: number) =>
    setDay((d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
  const isToday = isoDay(new Date()) === date;
  const share = async () => {
    if (!r) return;
    const text = `${t('freport.title')} · ${r.kiosk} · ${day.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}\n${t('freport.orders')}: ${r.ordersHandled}\n${t('freport.revenue')}: ${formatFcfa(r.revenueFcfa)}\n${t('freport.clients')}: ${r.clientsServed}\n${t('freport.commission')}: ${formatFcfa(r.commission.amountFcfa)} (${r.commission.percent} %)\n${r.topProducts.map((p) => `• ${p.productName}: ${formatFcfa(p.fcfa)} · ${p.kg} kg`).join('\n')}`;
    try {
      if (navigator.share) await navigator.share({ title: t('freport.title'), text });
      else {
        await navigator.clipboard.writeText(text);
        toast(t('freport.copied'));
      }
    } catch {
      /* annulé */
    }
  };
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top">
      <ScreenHeader
        title={t('freport.title')}
        right={
          <button
            type="button"
            className="flex items-center gap-1 rounded-pill bg-surface px-3 py-1.5 text-caption font-bold text-primary shadow-card"
            onClick={() => void share()}
          >
            <Share2 size={14} strokeWidth={1.75} aria-hidden />
            {t('freport.share')}
          </button>
        }
      />
      <p className="text-caption text-ink-secondary">{r?.kiosk ?? ''}</p>
      <div className="mt-3 flex items-center justify-between rounded-card bg-surface px-2 py-2 shadow-card">
        <button
          type="button"
          aria-label={t('freport.prev')}
          className="h-10 w-10 rounded-pill bg-bg text-title2"
          onClick={() => shift(-1)}
        >
          ‹
        </button>
        <p className="text-body font-bold capitalize">
          {day.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
        </p>
        <button
          type="button"
          aria-label={t('freport.next')}
          disabled={isToday}
          className="h-10 w-10 rounded-pill bg-bg text-title2 disabled:opacity-30"
          onClick={() => shift(1)}
        >
          ›
        </button>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-cardgap">
        {(
          [
            [Package, r?.ordersHandled ?? 0, t('freport.orders'), 'bg-primary-soft'],
            [Coins, formatFcfa(r?.revenueFcfa ?? 0, false), t('freport.revenue'), 'bg-gold-soft'],
            [Users, r?.clientsServed ?? 0, t('freport.clients'), 'bg-info-soft'],
            [Star, r?.ratingOfDay ?? '—', t('freport.rating'), 'bg-surface'],
          ] as [LucideIcon, string | number, string, string][]
        ).map(([Icon, v, label, cls]) => (
          <div key={label} className={`rounded-card px-4 py-3 ${cls} shadow-card`}>
            <Icon size={20} strokeWidth={1.75} className="text-ink-secondary" aria-hidden />
            <p className="mt-1 text-title1 leading-none tabular-nums">{String(v)}</p>
            <p className="mt-1 text-caption text-ink-secondary">{label}</p>
          </div>
        ))}
      </div>
      <section className="mt-3 rounded-card bg-surface p-4 shadow-card">
        <h2 className="text-body font-bold">{t('freport.top')}</h2>
        {r && r.topProducts.length === 0 ? (
          <p className="mt-2 text-caption text-ink-secondary">{t('freport.noSales')}</p>
        ) : null}
        <ol className="mt-2 flex flex-col gap-2">
          {(r?.topProducts ?? []).map((p, i) => (
            <li key={p.productName} className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-pill bg-bg text-caption font-bold">
                {i + 1}
              </span>
              <span aria-hidden>{emojiFor({ name: p.productName, category: p.category })}</span>
              <span className="flex-1 text-body font-semibold">{p.productName}</span>
              <span className="text-right text-caption text-ink-secondary">
                <span className="block text-body font-bold text-ink">
                  {formatFcfa(p.fcfa, false)}
                </span>
                {p.kg} kg
              </span>
            </li>
          ))}
        </ol>
      </section>
      <section className="mt-3 rounded-card bg-ink px-5 py-4 text-white shadow-card">
        <p className="text-caption text-white/70">{t('freport.commission')}</p>
        <p className="mt-1 text-price leading-none">
          {formatFcfa(r?.commission.amountFcfa ?? 0, false)}{' '}
          <span className="text-body font-semibold text-white/80">FCFA</span>
        </p>
        <p className="mt-1 text-caption text-white/70">
          {t('freport.commissionHint', {
            pct: r?.commission.percent ?? 3,
            base: formatFcfa(r?.commission.baseFcfa ?? 0),
          })}
        </p>
      </section>
      {r?.sales.length ? (
        <section className="mt-3 rounded-card bg-surface p-4 shadow-card">
          <h2 className="text-body font-bold">{t('freport.sales')}</h2>
          <ul className="mt-2 divide-y divide-black/5">
            {r.sales.map((s) => (
              <li key={s.id} className="flex items-center justify-between py-2 text-caption">
                <span>
                  <span className="block text-body">{s.items}</span>
                  <span className="text-ink-secondary">
                    {new Date(s.at).toLocaleTimeString('fr-FR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}{' '}
                    · {t(`fsale.method.${s.method}`)}
                  </span>
                </span>
                <span className="text-body font-bold tabular-nums">
                  {formatFcfa(s.totalFcfa, false)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {r?.adjustments.length ? (
        <section className="mt-3 rounded-card bg-surface p-4 shadow-card">
          <h2 className="text-body font-bold">{t('freport.adjustments')}</h2>
          <ul className="mt-2 divide-y divide-black/5">
            {r.adjustments.map((a, i) => (
              <li key={i} className="flex items-center justify-between py-2 text-caption">
                <span>
                  {a.key} · {a.note}
                </span>
                <span
                  className={`font-bold ${a.deltaKg < 0 ? 'text-destructive' : 'text-primary'}`}
                >
                  {a.deltaKg > 0 ? '+' : ''}
                  {a.deltaKg} kg
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <div className="mt-3 pb-4">
        <Button
          variant="secondary"
          icon={<Share2 size={18} strokeWidth={2} />}
          onClick={() => void share()}
        >
          {t('freport.shareLong')}
        </Button>
        <p className="mt-1 text-center text-caption text-ink-secondary">{t('freport.pdfSoon')}</p>
      </div>
      <FranchiseTabBar />
    </main>
  );
}
