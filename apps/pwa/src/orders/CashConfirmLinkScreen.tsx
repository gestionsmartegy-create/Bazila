import { formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { BadgeCheck, CircleAlert, PackageCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from '../components/Toast.js';
import {
  confirmPublicCashOrder,
  getPublicCashOrder,
  type PublicCashOrder,
} from '../lib/orders-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { getAccessToken } from '../lib/session.js';

/**
 * Lien envoyé par SMS à l'acheteur d'une commande payée à la livraison : il confirme la réception
 * sans se connecter. Sa confirmation vaut preuve que la vente a eu lieu.
 */
export function CashConfirmLinkScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { token } = useParams({ strict: false }) as { token: string };
  const key = ['cash-confirm', token];
  const q = useQuery({ queryKey: key, queryFn: () => getPublicCashOrder(token), retry: false });
  const confirm = useMutation({
    mutationFn: () => confirmPublicCashOrder(token),
    onSuccess: (d) => qc.setQueryData<PublicCashOrder>(key, d),
    onError: () => toast(t('cash.link.error')),
  });
  const o = q.data;
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top safe-bottom">
      <h1 className="mt-8 text-title1">{t('cash.link.title')}</h1>
      {q.isError ? (
        <p className="mt-6 flex items-start gap-2 rounded-card bg-surface p-4 text-body shadow-card">
          <CircleAlert size={20} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden />
          {t('cash.link.invalid')}
        </p>
      ) : o ? (
        <section className="mt-6 rounded-card bg-surface p-4 shadow-card">
          <p className="text-caption text-ink-secondary">
            {t('cash.link.order', { ref: o.reference })}
          </p>
          <ul className="mt-2 text-body">
            {o.items.map((i) => (
              <li key={i.productName}>{`${i.qtyKg} kg ${i.productName}`}</li>
            ))}
          </ul>
          <p className="mt-3 flex justify-between text-body font-bold">
            <span>{t('cash.link.total')}</span>
            <span className="tabular-nums">{formatFcfa(o.totalFcfa)}</span>
          </p>
          {o.buyerConfirmedAt ? (
            <p
              className="mt-4 flex items-center gap-2 rounded-card bg-primary-soft px-3 py-2 text-body text-primary-dark"
              role="status"
            >
              <BadgeCheck size={20} strokeWidth={1.75} aria-hidden />
              {t('cash.link.done')}
            </p>
          ) : o.status === 'cancelled' ? (
            <p className="mt-4 text-body text-ink-secondary">{t('cash.link.cancelled')}</p>
          ) : o.confirmable ? (
            <>
              <p className="mt-4 text-body">{t('cash.link.question')}</p>
              <Button
                className="mt-3"
                icon={<PackageCheck size={20} strokeWidth={2} />}
                loading={confirm.isPending}
                onClick={() => confirm.mutate()}
              >
                {t('cash.link.confirm')}
              </Button>
              <p className="mt-3 text-caption text-ink-secondary">{t('cash.link.problem')}</p>
            </>
          ) : (
            <p className="mt-4 text-body text-ink-secondary">{t('cash.link.notYet')}</p>
          )}
        </section>
      ) : null}
      {getAccessToken() ? (
        <Button
          className="mt-4"
          variant="secondary"
          onClick={() => void navigate({ to: '/orders' })}
        >
          {t('cash.link.openApp')}
        </Button>
      ) : null}
    </main>
  );
}
