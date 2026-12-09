import { formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ArrowDownToLine, Check, IdCard, Landmark, Smartphone, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PinPad } from '../components/PinPad.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { ApiError } from '../lib/api.js';
import { getWithdrawOptions, withdraw } from '../lib/revenue-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

/** US-PROD-011 · Retrait vers Wave : montant par pas de 5 000, raccourcis, confirmation par PIN. */
export function WithdrawScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const opt = useQuery({
    queryKey: ['producer', 'withdraw-options'],
    queryFn: getWithdrawOptions,
    staleTime: 0,
  });
  const [amount, setAmount] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [pinError, setPinError] = useState(0);
  const o = opt.data;
  useEffect(() => {
    if (o && amount === 0)
      setAmount(Math.min(o.maxFcfa, Math.max(0, Math.floor(o.maxFcfa / o.step) * o.step)));
  }, [o, amount]);
  const mut = useMutation({
    mutationFn: (pin: string) => withdraw({ amountFcfa: amount, pin }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['producer'] });
      toast(
        r.status === 'done'
          ? t('withdraw.done', { amount: formatFcfa(r.amountFcfa) })
          : t('withdraw.pending'),
      );
      void navigate({ to: '/producer/revenue', replace: true });
    },
    onError: (e) => {
      const code =
        e instanceof ApiError ? ((e.body as { error?: string })?.error ?? 'network') : 'network';
      if (code === 'wrong_pin') {
        setPinError((n) => n + 1);
        toast(t('withdraw.wrongPin'));
      } else {
        setConfirming(false);
        toast(t(`withdraw.errors.${code}`, { defaultValue: t('phone.errors.network') }));
      }
    },
  });
  if (!o) return <main className="h-full bg-surface" />;
  const step = o.step;
  const clamp = (v: number) => Math.max(0, Math.min(o.maxFcfa, Math.floor(v / step) * step));
  const wave = o.destinations.find((d) => d.kind === 'wave');

  if (confirming)
    return (
      <main className="flex h-full flex-col bg-surface px-page safe-top safe-bottom">
        <ScreenHeader title={t('withdraw.confirmTitle')} onBack={() => setConfirming(false)} />
        <p className="mt-6 text-center text-body text-ink-secondary">
          {t('withdraw.confirmHint', { amount: formatFcfa(amount), phone: wave?.masked ?? '' })}
        </p>
        <div className="mt-8">
          <PinPad
            disabled={mut.isPending}
            resetKey={pinError}
            onComplete={(pin) => mut.mutate(pin)}
          />
        </div>
      </main>
    );

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <ScreenHeader
        title={t('withdraw.title')}
        onBack={() => void navigate({ to: '/producer/revenue' })}
      />
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-card bg-primary-soft px-2 py-3">
          <p className="text-[11px] text-ink-secondary">{t('revenue.balance')}</p>
          <p className="text-body font-bold text-primary-dark">
            {formatFcfa(o.balanceFcfa, false)}
          </p>
        </div>
        <div className="rounded-card bg-gold-soft px-2 py-3">
          <p className="text-[11px] text-ink-secondary">{t('revenue.pending')}</p>
          <p className="text-body font-bold">{formatFcfa(o.pendingFcfa, false)}</p>
        </div>
        <div className="rounded-card bg-bg px-2 py-3">
          <p className="text-[11px] text-ink-secondary">{t('revenue.month')}</p>
          <p className="text-body font-bold">+{formatFcfa(o.monthFcfa, false)}</p>
        </div>
      </div>
      {!o.kycApproved ? (
        <button
          type="button"
          onClick={() => void navigate({ to: '/profile/kyc' })}
          className="mt-3 w-full rounded-card bg-gold-soft px-4 py-2.5 text-left text-caption text-ink"
        >
          <IdCard
            size={16}
            strokeWidth={1.75}
            className="mr-1 inline-block align-text-bottom"
            aria-hidden
          />
          {t('withdraw.kycCap', {
            cap: formatFcfa(o.capWithoutKycFcfa),
            left: formatFcfa(o.maxFcfa),
          })}{' '}
          <span className="font-bold text-primary">{t('withdraw.verify')} ›</span>
        </button>
      ) : null}

      <h2 className="mt-5 text-body font-bold">{t('withdraw.amount')}</h2>
      <div className="mt-2 flex items-center gap-2" role="group" aria-label={t('withdraw.amount')}>
        <button
          type="button"
          aria-label="−"
          className="h-12 w-12 rounded-button bg-bg text-title2"
          onClick={() => setAmount((v) => clamp(v - step))}
        >
          −
        </button>
        <span className="flex-1 rounded-button bg-bg py-3 text-center text-title1 tabular-nums">
          {formatFcfa(amount, false)}{' '}
          <span className="text-caption font-semibold text-ink-secondary">FCFA</span>
        </span>
        <button
          type="button"
          aria-label="+"
          className="h-12 w-12 rounded-button bg-primary-soft text-title2 text-primary-dark"
          onClick={() => setAmount((v) => clamp(v + step))}
        >
          +
        </button>
      </div>
      <div className="mt-2 flex gap-2">
        {[50_000, 100_000].map((v) => (
          <button
            key={v}
            type="button"
            disabled={v > o.maxFcfa}
            onClick={() => setAmount(clamp(v))}
            className={`flex-1 rounded-pill py-2 text-caption font-bold ${amount === v ? 'bg-ink text-white' : 'bg-bg text-ink'} disabled:opacity-40`}
          >
            {formatFcfa(v, false)}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setAmount(clamp(o.maxFcfa))}
          className={`flex-1 rounded-pill py-2 text-caption font-bold ${amount === clamp(o.maxFcfa) && amount > 0 ? 'bg-ink text-white' : 'bg-bg text-ink'}`}
        >
          {t('withdraw.all')}
        </button>
      </div>

      <h2 className="mt-5 text-body font-bold">{t('withdraw.to')}</h2>
      <ul className="mt-2 flex flex-col gap-2">
        {o.destinations.map((d) => (
          <li
            key={d.kind}
            className={`flex items-center gap-3 rounded-card border-2 px-4 py-3 ${d.available ? 'border-info bg-info-soft' : 'border-transparent bg-bg opacity-60'}`}
          >
            {d.kind === 'wave' ? (
              <Wallet
                size={20}
                strokeWidth={1.75}
                className="shrink-0 text-ink-secondary"
                aria-hidden
              />
            ) : d.kind === 'orange_money' ? (
              <Smartphone
                size={20}
                strokeWidth={1.75}
                className="shrink-0 text-ink-secondary"
                aria-hidden
              />
            ) : (
              <Landmark
                size={20}
                strokeWidth={1.75}
                className="shrink-0 text-ink-secondary"
                aria-hidden
              />
            )}
            <span className="min-w-0 flex-1">
              <span className="block text-body font-bold">{t(`withdraw.dest.${d.kind}`)}</span>
              <span className="block text-caption text-ink-secondary">
                {d.available ? d.masked : t('checkout.soon')}
              </span>
            </span>
            {d.available ? (
              <span
                className="flex h-6 w-6 items-center justify-center rounded-pill bg-info text-white"
                aria-hidden
              >
                <Check size={14} strokeWidth={2.5} />
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="mt-3 flex justify-between text-caption text-ink-secondary">
        <span>{t('withdraw.fee')}</span>
        <span className="flex items-center gap-1 font-bold text-primary">
          {o.feeLabel} <Check size={14} strokeWidth={2} aria-hidden />
        </span>
      </p>
      <div className="mt-auto pt-5">
        <Button
          icon={<ArrowDownToLine size={18} strokeWidth={2} />}
          disabled={amount < step || amount > o.maxFcfa || !o.hasPin}
          onClick={() => setConfirming(true)}
        >
          {t('withdraw.cta', { amount: formatFcfa(amount) })}
        </Button>
        {!o.hasPin ? (
          <p className="mt-2 text-center text-caption text-destructive">{t('withdraw.noPin')}</p>
        ) : (
          <p className="mt-2 text-center text-caption text-ink-secondary">
            {t('withdraw.pinNote')}
          </p>
        )}
      </div>
    </main>
  );
}
