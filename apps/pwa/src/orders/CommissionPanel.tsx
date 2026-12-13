import { formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, CircleAlert, Clock } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from '../components/Toast.js';
import { ApiError } from '../lib/api.js';
import { useNavigate } from '@tanstack/react-router';
import {
  claimCommission,
  payCommission,
  payCommissionWithCredit,
  timeOf,
  relativeDate,
  type OrderDetail,
} from '../lib/orders-api.js';
import { BrandMark } from './BrandMark.js';

/**
 * Paiement à la livraison, vue producteur : régler la commission pour valider la commande, puis,
 * si la livraison n'a pas eu lieu, demander son remboursement.
 */
export function CommissionPanel({
  order,
  draft,
  onDraft,
}: {
  order: OrderDetail;
  /**
   * Réclamation en cours de saisie, gardée par l'écran parent : la liste se recharge toutes les
   * 30 s et ne doit pas effacer ce que le producteur écrit. null = formulaire fermé.
   */
  draft: string | null;
  onDraft: (reason: string | null) => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const c = order.commission;
  const claiming = draft !== null;
  const reason = draft ?? '';
  const pay = useMutation({
    mutationFn: (method: 'wave' | 'orange_money') => payCommission(order.id, method),
    onSuccess: (r) => {
      if (r.launchUrl) window.location.assign(r.launchUrl);
    },
    onError: (e) =>
      toast(
        e instanceof ApiError &&
          (e.body as { error?: string } | null)?.error === 'method_unavailable'
          ? t('commission.methodUnavailable')
          : t('commission.payError'),
      ),
  });
  const navigate = useNavigate();
  const payCredit = useMutation({
    mutationFn: () => payCommissionWithCredit(order.id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['producer'] });
      toast(t('commission.paidWithCredit'));
    },
    onError: (e) =>
      toast(
        e instanceof ApiError &&
          (e.body as { error?: string } | null)?.error === 'credit_insufficient'
          ? t('commission.creditInsufficient')
          : t('commission.payError'),
      ),
  });
  const claim = useMutation({
    mutationFn: () => claimCommission(order.id, reason.trim()),
    onSuccess: () => {
      onDraft(null);
      void qc.invalidateQueries({ queryKey: ['producer'] });
      toast(t('commission.claimSent'));
    },
    onError: () => toast(t('commission.claimError')),
  });
  if (!c) return null;
  const amount = formatFcfa(c.amountFcfa);

  if (c.status === 'due' && order.status !== 'cancelled')
    return (
      <section className="mt-3 rounded-card bg-gold-soft p-3">
        <h3 className="flex items-center gap-1.5 text-caption font-bold">
          <Clock size={16} strokeWidth={1.75} aria-hidden />
          {t('commission.dueTitle')}
        </h3>
        <p className="mt-1 text-caption text-ink-secondary">
          {t('commission.dueBody', {
            amount,
            time: `${relativeDate(c.dueBy)} ${timeOf(c.dueBy)}`,
          })}
        </p>
        <div className="mt-3 flex flex-col gap-2">
          <Button
            variant="primary"
            loading={payCredit.isPending}
            disabled={payCredit.isPending || pay.isPending}
            onClick={() => payCredit.mutate()}
          >
            {t('commission.payCredit')}
          </Button>
          {(['wave', 'orange_money'] as const).map((m) => (
            <Button
              key={m}
              variant="secondary"
              icon={<BrandMark method={m} small />}
              loading={pay.isPending && pay.variables === m}
              disabled={pay.isPending}
              onClick={() => pay.mutate(m)}
            >
              {m === 'wave' ? t('commission.payWave') : t('commission.payOm')}
            </Button>
          ))}
          <button
            type="button"
            className="text-caption font-bold text-primary"
            onClick={() => void navigate({ to: '/producer/credit' })}
          >
            {t('commission.topupLink')}
          </button>
        </div>
      </section>
    );

  const line = (icon: ReactNode, text: string, tone = 'text-ink-secondary') => (
    <p className={`mt-3 flex items-start gap-1.5 text-caption ${tone}`}>
      {icon}
      <span>{text}</span>
    </p>
  );
  const ok = <BadgeCheck size={14} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden />;
  const warn = <CircleAlert size={14} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden />;
  if (c.status === 'void') return line(warn, t('commission.void'));
  if (c.status === 'claimed') return line(warn, t('commission.claimed'));
  if (c.status === 'to_refund') return line(ok, t('commission.toRefund', { amount }));
  if (c.status === 'refunded')
    return line(
      ok,
      c.paidVia === 'credit'
        ? t('commission.recredited', { amount })
        : t('commission.refunded', { ref: c.refundRef ?? '—' }),
      'text-primary-dark',
    );

  // Réglée : la vente est acquise ; recours possible si la livraison n'a pas eu lieu
  const canClaim = !order.cash?.buyerConfirmedAt && order.status !== 'cancelled';
  return (
    <>
      {line(
        ok,
        c.paidVia === 'credit'
          ? t('commission.paidCredit', { amount })
          : t('commission.paid', { amount }),
        'text-primary-dark',
      )}
      {c.decisionNote ? line(warn, t('commission.rejected', { note: c.decisionNote })) : null}
      {canClaim && !claiming ? (
        <button
          type="button"
          className="mt-2 text-caption font-bold text-primary"
          onClick={() => onDraft('')}
        >
          {t('commission.claimLink')}
        </button>
      ) : null}
      {canClaim && claiming ? (
        <div className="mt-2 rounded-card bg-bg p-3">
          <label className="block text-caption font-bold">
            {t('commission.claimLabel')}
            <textarea
              value={reason}
              onChange={(e) => onDraft(e.target.value)}
              placeholder={t('commission.claimPlaceholder')}
              maxLength={500}
              rows={2}
              className="mt-1 w-full rounded-button border border-black/10 bg-surface px-3 py-2 text-body font-normal"
            />
          </label>
          <Button
            className="mt-2"
            variant="secondary"
            disabled={reason.trim().length < 3}
            loading={claim.isPending}
            onClick={() => claim.mutate()}
          >
            {t('commission.claimSend')}
          </Button>
        </div>
      ) : null}
    </>
  );
}
