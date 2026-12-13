import {
  CATEGORY_LABELS,
  formatFcfa,
  type PlatformSettings,
  type ProductCategory,
} from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AdminTabBar } from '../components/AdminTabBar.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import {
  getAdminMarketPrices,
  getAdminSettings,
  putAdminSettings,
  putMarketPrice,
} from '../lib/admin-api.js';
import { emojiFor } from '../lib/catalog-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

type NumKey = Exclude<keyof PlatformSettings, 'supportPhone'>;
const FIELDS: { key: NumKey; unit: string }[] = [
  { key: 'producerCommissionPercent', unit: '%' },
  { key: 'franchiseCommissionPercent', unit: '%' },
  { key: 'deliveryMaxKg', unit: 'kg' },
  { key: 'franchiseDeliveryFeeFcfa', unit: 'FCFA' },
  { key: 'withdrawalCapWithoutKycFcfa', unit: 'FCFA' },
  { key: 'cashOnDeliveryCapFcfa', unit: 'FCFA' },
  { key: 'cashCommissionPayHours', unit: 'h' },
  { key: 'commissionCreditLowFcfa', unit: 'FCFA' },
  { key: 'offerExpiryMinutes', unit: 'min' },
  { key: 'pickupReminderHours', unit: 'h' },
  { key: 'negotiationMinKg', unit: 'kg' },
  { key: 'oversupplyThresholdKg', unit: 'kg' },
];

/** US-ADM-006 · Règles métier modifiables sans déploiement + saisie des prix du marché. */
export function AdminSettingsScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'settings'], queryFn: getAdminSettings });
  const prices = useQuery({ queryKey: ['admin', 'market-prices'], queryFn: getAdminMarketPrices });
  const [form, setForm] = useState<Record<string, string>>({});
  const initialised = useRef(false);
  useEffect(() => {
    // Initialisation unique : un rafraîchissement en arrière-plan ne doit pas écraser la saisie en cours.
    if (q.data && !initialised.current) {
      initialised.current = true;
      setForm(Object.fromEntries(Object.entries(q.data.current).map(([k, v]) => [k, String(v)])));
    }
  }, [q.data]);
  const save = useMutation({
    mutationFn: () => {
      const patch: Record<string, number | string> = {};
      for (const f of FIELDS) {
        const n = Number(form[f.key]);
        if (Number.isFinite(n) && n !== q.data?.current[f.key]) patch[f.key] = n;
      }
      if (form['supportPhone'] && form['supportPhone'] !== q.data?.current.supportPhone)
        patch['supportPhone'] = form['supportPhone'];
      return putAdminSettings(patch as Partial<PlatformSettings>);
    },
    onSuccess: (r) => {
      setForm(Object.fromEntries(Object.entries(r.current).map(([k, v]) => [k, String(v)])));
      void qc.invalidateQueries({ queryKey: ['admin', 'settings'] });
      void qc.invalidateQueries({ queryKey: ['settings'] });
      toast(t('asettings.saved'));
    },
    onError: () => toast(t('asettings.error')),
  });
  // Prix du marché
  const [pName, setPName] = useState('');
  const [pCat, setPCat] = useState<ProductCategory>('legumes');
  const [pPrice, setPPrice] = useState('');
  const [pSource, setPSource] = useState('Marché Sandaga, Dakar');
  const setPrice = useMutation({
    mutationFn: () =>
      putMarketPrice({
        productName: pName.trim(),
        category: pCat,
        pricePerKg: Number(pPrice),
        source: pSource.trim() || 'Marché Sandaga, Dakar',
      }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['admin', 'market-prices'] });
      void qc.invalidateQueries({ queryKey: ['market'] });
      toast(t('asettings.priceSaved', { name: r.productName, p: formatFcfa(r.pricePerKg) }));
      setPName('');
      setPPrice('');
    },
    onError: () => toast(t('asettings.error')),
  });
  const pick = (m: {
    productName: string;
    category: ProductCategory;
    pricePerKg: number;
    source: string;
  }) => {
    setPName(m.productName);
    setPCat(m.category);
    setPPrice(String(m.pricePerKg));
    setPSource(m.source);
  };
  const dirty = q.data
    ? FIELDS.some((f) => Number(form[f.key]) !== q.data!.current[f.key]) ||
      (form['supportPhone'] ?? '') !== q.data.current.supportPhone
    : false;

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top">
      <ScreenHeader title={t('asettings.title')} onBack={() => void navigate({ to: '/home' })} />

      <section className="mt-3 rounded-card bg-surface p-4 shadow-card">
        <h2 className="text-body font-bold">{t('asettings.rules')}</h2>
        <p className="text-caption text-ink-secondary">{t('asettings.rulesHint')}</p>
        <div className="mt-3 flex flex-col divide-y divide-black/5">
          {FIELDS.map((f) => (
            <label key={f.key} className="flex items-center gap-3 py-2.5">
              <span className="flex-1 text-body">
                {t(`asettings.field.${f.key}`)}
                {q.data && f.key in q.data.overrides ? (
                  <span className="ml-1 text-caption text-gold">●</span>
                ) : null}
              </span>
              <input
                type="number"
                inputMode="numeric"
                value={form[f.key] ?? ''}
                onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))}
                className="w-24 rounded-button border border-black/10 bg-bg px-2 py-1.5 text-right text-body font-bold tabular-nums"
              />
              <span className="w-10 text-caption text-ink-secondary">{f.unit}</span>
            </label>
          ))}
          <label className="flex items-center gap-3 py-2.5">
            <span className="flex-1 text-body">{t('asettings.field.supportPhone')}</span>
            <input
              type="tel"
              value={form['supportPhone'] ?? ''}
              onChange={(e) => setForm((s) => ({ ...s, supportPhone: e.target.value }))}
              className="w-40 rounded-button border border-black/10 bg-bg px-2 py-1.5 text-right text-body font-bold"
            />
          </label>
        </div>
        <Button
          className="mt-3"
          icon="💾"
          disabled={!dirty}
          loading={save.isPending}
          onClick={() => save.mutate()}
        >
          {t('asettings.save')}
        </Button>
        <p className="mt-2 text-caption text-ink-secondary">{t('asettings.overrideLegend')}</p>
      </section>

      <section className="mt-4 rounded-card bg-surface p-4 shadow-card">
        <h2 className="text-body font-bold">📈 {t('asettings.market')}</h2>
        <p className="text-caption text-ink-secondary">{t('asettings.marketHint')}</p>
        <ul className="mt-3 flex flex-col divide-y divide-black/5">
          {(prices.data ?? []).map((m) => (
            <li key={m.searchName}>
              <button
                type="button"
                className="flex w-full items-center gap-2 py-2 text-left"
                onClick={() => pick(m)}
              >
                <span aria-hidden>{emojiFor({ name: m.productName, category: m.category })}</span>
                <span className="flex-1 text-body">{m.productName}</span>
                <span className="text-body font-bold tabular-nums">
                  {formatFcfa(m.pricePerKg)}/kg
                </span>
                <span
                  className={`w-14 text-right text-caption font-bold ${m.trendPct > 0 ? 'text-primary' : m.trendPct < 0 ? 'text-destructive' : 'text-ink-secondary'}`}
                >
                  {m.trendPct > 0 ? '+' : ''}
                  {m.trendPct}%
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-3 rounded-card bg-bg p-3">
          <p className="text-caption font-bold">{t('asettings.newPrice')}</p>
          <input
            value={pName}
            onChange={(e) => setPName(e.target.value)}
            placeholder={t('asettings.productName')}
            aria-label={t('asettings.productName')}
            className="mt-2 w-full rounded-button border border-black/10 bg-surface px-3 py-2 text-body"
          />
          <div
            className="mt-2 flex flex-wrap gap-1.5"
            role="radiogroup"
            aria-label={t('asettings.category')}
          >
            {(Object.keys(CATEGORY_LABELS) as ProductCategory[]).map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={pCat === c}
                onClick={() => setPCat(c)}
                className={`rounded-pill px-2.5 py-1 text-[11px] font-semibold ${pCat === c ? 'bg-ink text-white' : 'bg-surface text-ink'}`}
              >
                {CATEGORY_LABELS[c]}
              </button>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <input
              type="number"
              inputMode="numeric"
              value={pPrice}
              onChange={(e) => setPPrice(e.target.value)}
              placeholder={t('asettings.pricePerKg')}
              aria-label={t('asettings.pricePerKg')}
              className="w-32 rounded-button border border-black/10 bg-surface px-3 py-2 text-body font-bold tabular-nums"
            />
            <input
              value={pSource}
              onChange={(e) => setPSource(e.target.value)}
              aria-label={t('asettings.source')}
              className="min-w-0 flex-1 rounded-button border border-black/10 bg-surface px-3 py-2 text-body"
            />
          </div>
          <Button
            className="mt-2"
            variant="secondary"
            icon="📈"
            disabled={pName.trim().length < 2 || !(Number(pPrice) > 0)}
            loading={setPrice.isPending}
            onClick={() => setPrice.mutate()}
          >
            {t('asettings.savePrice')}
          </Button>
        </div>
      </section>
      <div className="pb-4" />
      <AdminTabBar />
    </main>
  );
}
