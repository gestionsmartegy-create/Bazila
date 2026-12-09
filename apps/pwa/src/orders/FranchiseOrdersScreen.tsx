import {
  Camera,
  Check,
  Package,
  PackageCheck,
  ShoppingBag,
  TriangleAlert,
  Truck,
} from 'lucide-react';
import { formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FranchiseTabBar } from '../components/FranchiseTabBar.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { ApiError } from '../lib/api.js';
import { emojiFor } from '../lib/catalog-api.js';
import {
  getKioskOrders,
  markOrderReady,
  pickupByCode,
  relativeDate,
  timeOf,
} from '../lib/orders-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { canScan, QrScanner } from '../components/QrScanner.js';

/** US-FRA-002 (socle) · File Click & Collect : reçu au kiosque → disponible ; validation du code de retrait. */
export function FranchiseOrdersScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['franchise', 'orders'],
    queryFn: getKioskOrders,
    staleTime: 0,
    refetchInterval: 30_000,
  });
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const inv = () => {
    void qc.invalidateQueries({ queryKey: ['franchise'] });
  };
  const ready = useMutation({
    mutationFn: markOrderReady,
    onSuccess: () => (inv(), toast(t('forders.readyToast'))),
  });
  const pickup = useMutation({
    mutationFn: () => pickupByCode(code),
    onSuccess: (d) => {
      inv();
      setCode('');
      setError(null);
      toast(t('forders.pickedToast', { ref: d.reference }));
    },
    onError: (e) =>
      setError(
        e instanceof ApiError ? ((e.body as { error?: string })?.error ?? 'network') : 'network',
      ),
  });
  const items = q.data?.items ?? [];
  const waiting = items.filter((o) => o.active);
  const done = items.filter((o) => !o.active);
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top">
      <ScreenHeader
        title={t('forders.title')}
        right={
          <span className="rounded-pill bg-gold-soft px-2.5 py-1 text-badge text-ink">
            {t('forders.pending', { n: waiting.length })}
          </span>
        }
      />
      <p className="text-caption text-ink-secondary">{q.data?.kiosk?.name ?? ''}</p>

      <section className="mt-3 rounded-card bg-surface p-4 shadow-card">
        <h2 className="text-body font-bold">{t('forders.validate')}</h2>
        <p className="text-caption text-ink-secondary">{t('forders.validateHint')}</p>
        <div className="mt-2 flex gap-2">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="BZ-2847"
            aria-label={t('forders.code')}
            className="min-w-0 flex-1 rounded-button border border-black/10 bg-bg px-3 py-2.5 text-body font-bold tracking-widest"
          />
          <Button
            className="!w-auto"
            icon={<Check size={18} strokeWidth={2} />}
            disabled={code.trim().length < 4}
            loading={pickup.isPending}
            onClick={() => pickup.mutate()}
          >
            {t('forders.confirm')}
          </Button>
          {canScan() ? (
            <button
              type="button"
              aria-label={t('scan.title')}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-button bg-ink text-white"
              onClick={() => setScanning(true)}
            >
              <Camera size={20} strokeWidth={1.75} aria-hidden />
            </button>
          ) : null}
        </div>
        {error ? (
          <p
            className="mt-2 rounded-card bg-destructive-soft px-3 py-2 text-caption font-semibold text-destructive"
            role="alert"
          >
            {t(`forders.errors.${error}`, { defaultValue: t('phone.errors.network') })}
          </p>
        ) : null}
      </section>

      <ul className="mt-4 flex flex-col gap-cardgap">
        {waiting.map((o) => (
          <li
            key={o.id}
            className={`rounded-card bg-surface p-4 shadow-card ${o.status === 'ready_for_pickup' ? 'ring-2 ring-primary' : o.status === 'in_transit' ? 'ring-2 ring-gold' : ''}`}
          >
            <div className="flex items-start gap-3">
              <span
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-button bg-primary-soft text-2xl"
                aria-hidden
              >
                {o.items[0] ? (
                  emojiFor({ name: o.items[0].productName, category: o.items[0].category })
                ) : (
                  <ShoppingBag size={22} strokeWidth={1.75} className="text-primary" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-body font-bold">{o.buyer.name}</p>
                <p className="text-caption text-ink-secondary">
                  {o.reference} ·{' '}
                  {o.items.map((i) => `${i.productName} · ${i.qtyKg} kg`).join(', ')} ·{' '}
                  {formatFcfa(o.totalFcfa)}
                </p>
                <p
                  className={`mt-1 flex flex-wrap items-center gap-1 text-caption font-semibold ${o.status === 'ready_for_pickup' ? 'text-primary' : o.status === 'in_transit' ? 'text-gold' : 'text-ink-secondary'}`}
                >
                  {o.status === 'in_transit' ? (
                    <>
                      <Truck size={14} strokeWidth={1.75} aria-hidden />
                      {t('forders.enRoute')}
                    </>
                  ) : o.status === 'ready_for_pickup' ? (
                    <>
                      <Check size={14} strokeWidth={1.75} aria-hidden />
                      {`${t('forders.ready')}${o.readyAt ? ` · ${t('forders.waitingSince', { t: timeOf(o.readyAt) })}` : ''}`}
                      {o.overdue ? (
                        <>
                          {' · '}
                          <TriangleAlert size={14} strokeWidth={1.75} aria-hidden />
                          {t('forders.overdue')}
                        </>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <Package size={14} strokeWidth={1.75} aria-hidden />
                      {t('forders.producerSide')}
                    </>
                  )}
                </p>
              </div>
            </div>
            {o.status === 'in_transit' ? (
              <Button
                className="mt-3"
                icon={<PackageCheck size={18} strokeWidth={2} />}
                loading={ready.isPending}
                onClick={() => ready.mutate(o.id)}
              >
                {t('forders.markReceived')}
              </Button>
            ) : o.status === 'ready_for_pickup' ? (
              <p className="mt-3 text-center text-caption text-ink-secondary">
                {t('forders.awaitCustomer')}
              </p>
            ) : null}
          </li>
        ))}
        {q.data && waiting.length === 0 ? (
          <li className="mt-6 text-center text-body text-ink-secondary">{t('forders.empty')}</li>
        ) : null}
      </ul>
      {done.length ? (
        <>
          <h2 className="mt-6 text-caption font-bold uppercase tracking-wide text-ink-secondary">
            {t('forders.history')}
          </h2>
          <ul className="mt-2 flex flex-col gap-1.5 pb-4">
            {done.map((o) => (
              <li
                key={o.id}
                className="flex items-center justify-between rounded-card bg-surface px-4 py-2.5 text-caption text-ink-secondary shadow-card"
              >
                <span>
                  {o.buyer.name} · {o.reference}
                </span>
                <span className="flex items-center gap-1">
                  <Check size={14} strokeWidth={1.75} aria-hidden />
                  {o.deliveredAt ? `${relativeDate(o.deliveredAt)} ${timeOf(o.deliveredAt)}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="pb-4" />
      )}
      {scanning ? (
        <QrScanner
          onResult={(v) => {
            setScanning(false);
            setCode(v.toUpperCase());
            pickup.mutate();
          }}
          onClose={() => setScanning(false)}
        />
      ) : null}
      <FranchiseTabBar />
    </main>
  );
}
