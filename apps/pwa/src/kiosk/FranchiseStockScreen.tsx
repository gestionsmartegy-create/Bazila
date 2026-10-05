import { CATEGORY_LABELS, type ProductCategory } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { setFilters, useFilters } from '../catalog/filters-store.js';
import { FranchiseTabBar } from '../components/FranchiseTabBar.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { emojiFor } from '../lib/catalog-api.js';
import {
  addStockLine,
  adjustStock,
  getStock,
  LEVEL_BADGE,
  LEVEL_CLASS,
  LEVEL_LABEL,
  setCapacity,
  type StockLineDto,
} from '../lib/kiosk-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

/** US-FRA-003 · Stock du kiosque : jauges, badges Bas / Critique / Rupture, commander aux producteurs, ajustements tracés. */
export function FranchiseStockScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const filters = useFilters();
  const q = useQuery({ queryKey: ['franchise', 'stock'], queryFn: getStock, staleTime: 0 });
  const [adjusting, setAdjusting] = useState<StockLineDto | null>(null);
  const [delta, setDelta] = useState('-5');
  const [note, setNote] = useState('');
  const [capFor, setCapFor] = useState<StockLineDto | null>(null);
  const [cap, setCap] = useState('200');
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCat, setNewCat] = useState<ProductCategory>('legumes');
  const [newStock, setNewStock] = useState('0');
  const [newCap, setNewCap] = useState('200');
  const inv = () => void qc.invalidateQueries({ queryKey: ['franchise'] });
  const adjust = useMutation({
    mutationFn: () => adjustStock(adjusting!.key, Number(delta), note.trim()),
    onSuccess: () => (inv(), setAdjusting(null), setNote(''), toast(t('fstock.adjusted'))),
    onError: () => toast(t('fstock.error')),
  });
  const capacity = useMutation({
    mutationFn: () => setCapacity(capFor!.key, Number(cap)),
    onSuccess: () => (inv(), setCapFor(null), toast(t('fstock.capacitySaved'))),
  });
  const add = useMutation({
    mutationFn: () =>
      addStockLine({
        productName: newName.trim(),
        category: newCat,
        stockKg: Number(newStock) || 0,
        capacityKg: Number(newCap) || 200,
      }),
    onSuccess: () => (inv(), setAdding(false), setNewName(''), toast(t('fstock.added'))),
    onError: () => toast(t('fstock.error')),
  });
  const order = (s: StockLineDto) => {
    setFilters({
      ...filters,
      q: s.productName,
      minQtyKg: s.missingKg || undefined,
    } as typeof filters);
    void navigate({ to: '/search' });
  };
  const items = q.data?.items ?? [];
  const alerts = items.filter((i) => i.level !== 'ok');
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top">
      <ScreenHeader
        title={t('fstock.title')}
        right={
          <button
            type="button"
            className="text-caption font-bold text-primary"
            onClick={() => setAdding(true)}
          >
            + {t('fstock.add')}
          </button>
        }
      />
      {alerts.length ? (
        <section
          className="mt-3 flex items-center gap-3 rounded-card bg-destructive-soft px-4 py-3"
          role="status"
        >
          <span className="text-xl" aria-hidden>
            ⚠️
          </span>
          <p className="text-body font-bold text-destructive">
            {t('fstock.alertBanner', { n: alerts.length })}
          </p>
        </section>
      ) : null}
      <ul className="mt-3 flex flex-col gap-cardgap pb-4">
        {items.map((s) => (
          <li key={s.key} className="rounded-card bg-surface p-4 shadow-card">
            <div className="flex items-start gap-3">
              <span
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-button bg-primary-soft text-2xl"
                aria-hidden
              >
                {emojiFor({ name: s.productName, category: s.category })}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-body font-bold">
                  <span className="truncate">{s.productName}</span>
                  {s.level !== 'ok' ? (
                    <span
                      className={`rounded-pill px-2 py-0.5 text-[11px] font-bold ${LEVEL_BADGE[s.level]}`}
                    >
                      {LEVEL_LABEL[s.level]}
                    </span>
                  ) : null}
                </p>
                <div
                  className="mt-1.5 h-2 w-full overflow-hidden rounded-pill bg-bg"
                  role="progressbar"
                  aria-valuenow={s.stockKg}
                  aria-valuemin={0}
                  aria-valuemax={s.capacityKg}
                >
                  <div
                    className={`h-full rounded-pill ${LEVEL_CLASS[s.level]}`}
                    style={{
                      width: `${Math.min(100, Math.round((s.stockKg / Math.max(1, s.capacityKg)) * 100))}%`,
                    }}
                  />
                </div>
                <p className="mt-1 text-caption text-ink-secondary">
                  <span className="font-bold text-ink">{s.stockKg}</span> / {s.capacityKg} kg
                  <button
                    type="button"
                    className="ml-2 font-bold text-primary"
                    onClick={() => {
                      setCapFor(s);
                      setCap(String(s.capacityKg));
                    }}
                  >
                    {t('fstock.editCapacity')}
                  </button>
                </p>
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              {s.level !== 'ok' ? (
                <button
                  type="button"
                  className="flex-1 rounded-button bg-primary py-2.5 text-caption font-bold text-white"
                  onClick={() => order(s)}
                >
                  + {t('fstock.order')}
                </button>
              ) : null}
              <button
                type="button"
                className="flex-1 rounded-button bg-bg py-2.5 text-caption font-bold text-ink"
                onClick={() => {
                  setAdjusting(s);
                  setDelta('-5');
                }}
              >
                {t('fstock.adjust')}
              </button>
            </div>
          </li>
        ))}
        {q.data && items.length === 0 ? (
          <li className="mt-10 text-center text-body text-ink-secondary">{t('fstock.empty')}</li>
        ) : null}
      </ul>

      {adjusting ? (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/40"
          role="presentation"
          onClick={() => setAdjusting(null)}
        >
          <section
            role="dialog"
            aria-modal="true"
            className="w-full rounded-t-[28px] bg-surface px-page pt-5 safe-bottom"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-title2">
              {t('fstock.adjustTitle', { name: adjusting.productName })}
            </h2>
            <p className="text-caption text-ink-secondary">
              {t('fstock.adjustHint', { n: adjusting.stockKg })}
            </p>
            <div className="mt-3 flex gap-2">
              {['-1', '-5', '-10', '+10'].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setDelta(v)}
                  className={`flex-1 rounded-pill py-2 text-caption font-bold ${delta === v ? 'bg-ink text-white' : 'bg-bg text-ink'}`}
                >
                  {v} kg
                </button>
              ))}
            </div>
            <input
              type="number"
              inputMode="numeric"
              value={delta}
              onChange={(e) => setDelta(e.target.value)}
              aria-label={t('fstock.delta')}
              className="mt-2 w-full rounded-button border border-black/10 bg-bg px-3 py-2 text-body font-bold tabular-nums"
            />
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('fstock.notePlaceholder')}
              aria-label={t('fstock.note')}
              maxLength={120}
              className="mt-2 w-full rounded-button border border-black/10 bg-bg px-3 py-2 text-body"
            />
            <div className="mt-4 flex flex-col gap-2 pb-4">
              <Button
                icon="✓"
                disabled={!Number(delta) || note.trim().length < 3}
                loading={adjust.isPending}
                onClick={() => adjust.mutate()}
              >
                {t('fstock.confirmAdjust')}
              </Button>
              <Button variant="ghost" onClick={() => setAdjusting(null)}>
                {t('common.cancel')}
              </Button>
            </div>
          </section>
        </div>
      ) : null}
      {capFor ? (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/40"
          role="presentation"
          onClick={() => setCapFor(null)}
        >
          <section
            role="dialog"
            aria-modal="true"
            className="w-full rounded-t-[28px] bg-surface px-page pt-5 safe-bottom"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-title2">
              {t('fstock.capacityTitle', { name: capFor.productName })}
            </h2>
            <input
              type="number"
              inputMode="numeric"
              value={cap}
              onChange={(e) => setCap(e.target.value)}
              aria-label={t('fstock.capacity')}
              className="mt-3 w-full rounded-button border border-black/10 bg-bg px-3 py-2 text-body font-bold tabular-nums"
            />
            <div className="mt-4 flex flex-col gap-2 pb-4">
              <Button
                icon="✓"
                disabled={!(Number(cap) > 0)}
                loading={capacity.isPending}
                onClick={() => capacity.mutate()}
              >
                {t('common.save')}
              </Button>
              <Button variant="ghost" onClick={() => setCapFor(null)}>
                {t('common.cancel')}
              </Button>
            </div>
          </section>
        </div>
      ) : null}
      {adding ? (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/40"
          role="presentation"
          onClick={() => setAdding(false)}
        >
          <section
            role="dialog"
            aria-modal="true"
            className="w-full rounded-t-[28px] bg-surface px-page pt-5 safe-bottom"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-title2">{t('fstock.addTitle')}</h2>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t('fstock.productName')}
              aria-label={t('fstock.productName')}
              className="mt-3 w-full rounded-button border border-black/10 bg-bg px-3 py-2 text-body"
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
                  aria-checked={newCat === c}
                  onClick={() => setNewCat(c)}
                  className={`rounded-pill px-2.5 py-1 text-[11px] font-semibold ${newCat === c ? 'bg-ink text-white' : 'bg-bg text-ink'}`}
                >
                  {CATEGORY_LABELS[c]}
                </button>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <label className="flex-1 text-caption font-bold">
                {t('fstock.initialStock')}
                <input
                  type="number"
                  inputMode="numeric"
                  value={newStock}
                  onChange={(e) => setNewStock(e.target.value)}
                  className="mt-1 w-full rounded-button border border-black/10 bg-bg px-3 py-2 text-body font-bold"
                />
              </label>
              <label className="flex-1 text-caption font-bold">
                {t('fstock.capacity')}
                <input
                  type="number"
                  inputMode="numeric"
                  value={newCap}
                  onChange={(e) => setNewCap(e.target.value)}
                  className="mt-1 w-full rounded-button border border-black/10 bg-bg px-3 py-2 text-body font-bold"
                />
              </label>
            </div>
            <div className="mt-4 flex flex-col gap-2 pb-4">
              <Button
                icon="✓"
                disabled={newName.trim().length < 2}
                loading={add.isPending}
                onClick={() => add.mutate()}
              >
                {t('fstock.add')}
              </Button>
              <Button variant="ghost" onClick={() => setAdding(false)}>
                {t('common.cancel')}
              </Button>
            </div>
          </section>
        </div>
      ) : null}
      <FranchiseTabBar />
    </main>
  );
}
