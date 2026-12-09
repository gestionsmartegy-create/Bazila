import { Banknote, Check, Receipt, Smartphone } from 'lucide-react';
import { formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { ApiError } from '../lib/api.js';
import { emojiFor } from '../lib/catalog-api.js';
import { createSale, getStock, type SaleResult } from '../lib/kiosk-api.js';
import { brandOf } from '../orders/payment-brand.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

type Method = 'cash' | 'wave' | 'orange_money';

/** US-FRA-007 · Vente au comptoir : produits en stock, quantités, prix, encaissement, reçu SMS. */
export function CounterSaleScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const stock = useQuery({ queryKey: ['franchise', 'stock'], queryFn: getStock, staleTime: 0 });
  const [lines, setLines] = useState<Record<string, { qtyKg: number; pricePerKg: number }>>({});
  const [method, setMethod] = useState<Method>('cash');
  const [phone, setPhone] = useState('');
  const [done, setDone] = useState<SaleResult | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    if (done?.paymentQr)
      void QRCode.toDataURL(done.paymentQr, { margin: 1, width: 200 })
        .then(setQr)
        .catch(() => {});
  }, [done]);
  const items = (stock.data?.items ?? []).filter((s) => s.stockKg > 0);
  const chosen = Object.entries(lines).filter(([, l]) => l.qtyKg > 0);
  const total = chosen.reduce((n, [, l]) => n + l.qtyKg * l.pricePerKg, 0);
  const sale = useMutation({
    mutationFn: () =>
      createSale({
        items: chosen.map(([key, l]) => ({ key, qtyKg: l.qtyKg, pricePerKg: l.pricePerKg })),
        method,
        ...(phone.trim()
          ? { customerPhone: `+221${phone.replace(/\D/g, '').replace(/^221/, '')}` }
          : {}),
      }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['franchise'] });
      setDone(r);
    },
    onError: (e) =>
      toast(
        e instanceof ApiError
          ? t(`fsale.errors.${(e.body as { error?: string })?.error ?? 'network'}`, {
              defaultValue: t('phone.errors.network'),
            })
          : t('phone.errors.network'),
      ),
  });
  const set = (key: string, patch: Partial<{ qtyKg: number; pricePerKg: number }>, def: number) =>
    setLines((s) => ({
      ...s,
      [key]: { qtyKg: s[key]?.qtyKg ?? 0, pricePerKg: s[key]?.pricePerKg ?? def, ...patch },
    }));

  if (done)
    return (
      <main className="flex h-full flex-col items-center justify-center bg-surface px-page text-center safe-top safe-bottom">
        <span
          className="flex h-24 w-24 items-center justify-center rounded-pill bg-primary-soft text-primary"
          aria-hidden
        >
          <Check size={44} strokeWidth={2} />
        </span>
        <h1 className="mt-5 text-title1">{t('fsale.done')}</h1>
        <p className="mt-1 text-display tabular-nums">{formatFcfa(done.totalFcfa)}</p>
        <p className="text-caption text-ink-secondary">
          {done.items.map((i) => `${i.qtyKg} kg ${i.productName}`).join(', ')} ·{' '}
          {t(`fsale.method.${done.method}`)}
        </p>
        {qr ? (
          <div className="mt-5 rounded-card bg-bg p-4">
            <p className="text-caption font-bold">{t('fsale.showQr')}</p>
            <img src={qr} alt={t('fsale.qrAlt')} className="mx-auto mt-2 h-[180px] w-[180px]" />
          </div>
        ) : null}
        <div className="mt-8 flex w-full flex-col gap-2">
          <Button
            icon={<Receipt size={18} strokeWidth={2} />}
            onClick={() => {
              setDone(null);
              setLines({});
              setPhone('');
            }}
          >
            {t('fsale.another')}
          </Button>
          <Button variant="secondary" onClick={() => void navigate({ to: '/home' })}>
            {t('fsale.backHome')}
          </Button>
        </div>
      </main>
    );

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <ScreenHeader title={t('fsale.title')} onBack={() => void navigate({ to: '/home' })} />
      <p className="text-caption text-ink-secondary">{t('fsale.hint')}</p>
      <ul className="mt-3 flex flex-col gap-2">
        {items.map((s) => {
          const l = lines[s.key];
          const def = s.lastPricePerKg ?? 0;
          return (
            <li
              key={s.key}
              className={`rounded-card px-3 py-3 ${l?.qtyKg ? 'bg-primary-soft' : 'bg-bg'}`}
            >
              <div className="flex items-center gap-3">
                <span className="text-2xl" aria-hidden>
                  {emojiFor({ name: s.productName, category: s.category })}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-body font-bold">{s.productName}</span>
                  <span className="block text-caption text-ink-secondary">
                    {t('fsale.inStock', { n: s.stockKg })}
                  </span>
                </span>
                <div
                  className="flex items-center gap-1"
                  role="group"
                  aria-label={`${s.productName} · ${t('fsale.qty')}`}
                >
                  <button
                    type="button"
                    aria-label="−"
                    className="h-9 w-9 rounded-pill bg-surface text-title2"
                    onClick={() => set(s.key, { qtyKg: Math.max(0, (l?.qtyKg ?? 0) - 1) }, def)}
                  >
                    −
                  </button>
                  <span className="w-12 text-center text-body font-bold tabular-nums">
                    {l?.qtyKg ?? 0} kg
                  </span>
                  <button
                    type="button"
                    aria-label="+"
                    className="h-9 w-9 rounded-pill bg-surface text-title2"
                    onClick={() =>
                      set(s.key, { qtyKg: Math.min(s.stockKg, (l?.qtyKg ?? 0) + 1) }, def)
                    }
                  >
                    +
                  </button>
                </div>
              </div>
              {l?.qtyKg ? (
                <label className="mt-2 flex items-center gap-2 text-caption">
                  {t('fsale.pricePerKg')}
                  <input
                    type="number"
                    inputMode="numeric"
                    value={l.pricePerKg || ''}
                    onChange={(e) => set(s.key, { pricePerKg: Number(e.target.value) || 0 }, def)}
                    className="w-28 rounded-button border border-black/10 bg-surface px-2 py-1.5 text-right text-body font-bold tabular-nums"
                    aria-label={`${s.productName} · ${t('fsale.pricePerKg')}`}
                  />
                  <span className="ml-auto font-bold">{formatFcfa(l.qtyKg * l.pricePerKg)}</span>
                </label>
              ) : null}
            </li>
          );
        })}
        {stock.data && items.length === 0 ? (
          <li className="mt-6 text-center text-body text-ink-secondary">{t('fsale.noStock')}</li>
        ) : null}
      </ul>

      <h2 className="mt-5 text-body font-bold">{t('fsale.payment')}</h2>
      <div
        className="mt-2 grid grid-cols-3 gap-2"
        role="radiogroup"
        aria-label={t('fsale.payment')}
      >
        {(['cash', 'wave', 'orange_money'] as Method[]).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={method === m}
            onClick={() => setMethod(m)}
            className={`rounded-card border-2 px-2 py-3 text-center text-caption font-bold ${method === m ? 'border-primary bg-primary-soft' : 'border-transparent bg-bg'}`}
          >
            {m === 'cash' ? (
              <Banknote
                size={20}
                strokeWidth={1.75}
                className="mx-auto mb-1 block text-ink-secondary"
                aria-hidden
              />
            ) : (
              <Smartphone
                size={20}
                strokeWidth={1.75}
                className="mx-auto mb-1 block"
                style={{ color: brandOf(m).color }}
                aria-hidden
              />
            )}
            {t(`fsale.method.${m}`)}
          </button>
        ))}
      </div>
      <label className="mt-4 block text-caption font-bold text-ink-secondary">
        {t('fsale.customerPhone')}
        <input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="77 123 45 67"
          className="mt-1 w-full rounded-button border border-black/10 bg-bg px-3 py-2 text-body font-normal text-ink"
        />
      </label>
      <div className="mt-auto pt-5">
        <div className="mb-2 flex justify-between text-title2">
          <span>{t('cart.total')}</span>
          <span>{formatFcfa(total)}</span>
        </div>
        <Button
          icon={<Receipt size={18} strokeWidth={2} />}
          disabled={!chosen.length || chosen.some(([, l]) => !l.pricePerKg)}
          loading={sale.isPending}
          onClick={() => sale.mutate()}
        >
          {t('fsale.cta', { total: formatFcfa(total) })}
        </Button>
      </div>
    </main>
  );
}
