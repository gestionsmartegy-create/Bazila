import { formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { CircleAlert, Info } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { ApiError } from '../lib/api.js';
import { getCommissionCredit, topupCommissionCredit } from '../lib/credit-api.js';
import { relativeDate, timeOf } from '../lib/orders-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { BrandMark } from '../orders/BrandMark.js';

const SHORTCUTS = [1000, 2500, 5000, 10000];

/**
 * Crédit commission prépayé : solde, recharge Wave / Orange Money en montant libre et historique.
 * Tant que le crédit suffit, la commission des commandes payées à la livraison est prélevée dessus
 * et la commande est validée tout de suite. Le crédit n'est pas remboursable.
 */
export function CommissionCreditScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: ['producer', 'commission-credit'],
    queryFn: getCommissionCredit,
    staleTime: 0,
    refetchInterval: (qq) => (qq.state.data?.pendingTopups.length ? 5000 : false),
  });
  const [amount, setAmount] = useState('');
  useEffect(() => {
    const r = new URLSearchParams(window.location.search).get('topup');
    if (r === 'success') toast(t('credit.topupSuccess'));
    if (r === 'error') toast(t('credit.topupError'));
  }, [t]);
  const topup = useMutation({
    mutationFn: (method: 'wave' | 'orange_money') => topupCommissionCredit(Number(amount), method),
    onSuccess: (r) => {
      if (r.launchUrl) window.location.assign(r.launchUrl);
    },
    onError: (e) =>
      toast(
        e instanceof ApiError &&
          (e.body as { error?: string } | null)?.error === 'method_unavailable'
          ? t('commission.methodUnavailable')
          : t('credit.topupFailed'),
      ),
  });
  const c = q.data;
  const value = Number(amount);
  const valid =
    !!c && Number.isInteger(value) && value >= c.minTopupFcfa && value <= c.maxTopupFcfa;
  const low = !!c && c.lowThresholdFcfa > 0 && c.balanceFcfa < c.lowThresholdFcfa;

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page pb-8 safe-top safe-bottom">
      <ScreenHeader title={t('credit.title')} onBack={() => void navigate({ to: '/' })} />
      {!c ? null : (
        <>
          <section className="mt-3 rounded-card bg-primary-dark px-5 py-4 text-white shadow-card">
            <p className="text-caption text-white/80">{t('credit.balance')}</p>
            <p className="mt-1 text-price leading-none">
              {formatFcfa(c.balanceFcfa, false)}{' '}
              <span className="text-body font-semibold text-white/80">FCFA</span>
            </p>
            <p className="mt-2 text-caption text-white/80">
              {t('credit.how', { percent: c.commissionPercent })}
            </p>
          </section>
          {low ? (
            <p className="mt-3 flex items-start gap-1.5 rounded-card bg-gold-soft px-3 py-2 text-caption">
              <CircleAlert size={14} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden />
              {t('credit.low', { threshold: formatFcfa(c.lowThresholdFcfa) })}
            </p>
          ) : null}
          {c.dueCount > 0 ? (
            <button
              type="button"
              onClick={() => void navigate({ to: '/producer/orders' })}
              className="mt-3 w-full rounded-card bg-gold-soft px-3 py-2 text-left text-caption"
            >
              {t('credit.due', { count: c.dueCount })}{' '}
              <span className="font-bold text-primary">›</span>
            </button>
          ) : null}

          <section className="mt-5">
            <h2 className="text-title2">{t('credit.topupTitle')}</h2>
            <label className="mt-2 block text-caption font-bold">
              {t('credit.amount')}
              <div className="mt-1 flex items-center gap-2 rounded-button border border-black/10 bg-bg px-3">
                <input
                  inputMode="numeric"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 7))}
                  placeholder={String(c.minTopupFcfa * 10)}
                  className="min-h-cta w-full bg-transparent text-body font-normal outline-none"
                />
                <span className="text-caption text-ink-secondary">FCFA</span>
              </div>
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              {SHORTCUTS.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setAmount(String(v))}
                  className={`rounded-pill px-3 py-1.5 text-caption font-bold ${
                    value === v ? 'bg-primary text-white' : 'bg-bg text-ink'
                  }`}
                >
                  {formatFcfa(v, false)}
                </button>
              ))}
            </div>
            <p className="mt-2 text-caption text-ink-secondary">
              {t('credit.min', { min: formatFcfa(c.minTopupFcfa) })}
            </p>
            <p className="mt-3 flex items-start gap-1.5 rounded-card bg-bg px-3 py-2 text-caption">
              <Info size={14} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden />
              <span>
                <strong>{t('credit.nonRefundableTitle')}</strong> {t('credit.nonRefundable')}
              </span>
            </p>
            <div className="mt-3 flex flex-col gap-2">
              {(['wave', 'orange_money'] as const).map((m) => (
                <Button
                  key={m}
                  variant={m === 'wave' ? 'primary' : 'secondary'}
                  icon={<BrandMark method={m} small />}
                  disabled={!valid || topup.isPending}
                  loading={topup.isPending && topup.variables === m}
                  onClick={() => topup.mutate(m)}
                >
                  {m === 'wave' ? t('credit.topupWave') : t('credit.topupOm')}
                </Button>
              ))}
            </div>
            {c.pendingTopups.length ? (
              <p className="mt-2 text-caption text-ink-secondary">
                {t('credit.pending', { count: c.pendingTopups.length })}
              </p>
            ) : null}
          </section>

          <section className="mt-6">
            <h2 className="text-title2">{t('credit.history')}</h2>
            {c.entries.length === 0 ? (
              <p className="mt-2 text-caption text-ink-secondary">{t('credit.empty')}</p>
            ) : (
              <ul className="mt-2 divide-y divide-black/5">
                {c.entries.map((e) => (
                  <li key={e.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-body font-semibold">
                        {t(`credit.kind.${e.kind}`)}
                        {e.orderReference ? ` · ${e.orderReference}` : ''}
                      </p>
                      <p className="text-caption text-ink-secondary">
                        {relativeDate(e.createdAt)} {timeOf(e.createdAt)}
                        {e.kind === 'adjustment' && e.note ? ` · ${e.note}` : ''}
                      </p>
                    </div>
                    <p
                      className={`shrink-0 text-body font-bold tabular-nums ${
                        e.amountFcfa > 0 ? 'text-primary-dark' : 'text-ink'
                      }`}
                    >
                      {e.amountFcfa > 0 ? '+' : '−'}
                      {formatFcfa(Math.abs(e.amountFcfa))}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}
