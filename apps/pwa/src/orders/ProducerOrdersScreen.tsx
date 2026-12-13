import { Check, Coins, Package, Pause, ShoppingBasket, Store, Truck } from 'lucide-react';
import { formatFcfa, toE164Senegal } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ProducerTabBar } from '../components/ProducerTabBar.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { ApiError } from '../lib/api.js';
import { emojiFor } from '../lib/catalog-api.js';
import {
  CASH_CONFIRMABLE,
  confirmCash,
  downloadReceipt,
  getProducerOrders,
  hasReceipt,
  readyLabel,
  relativeDate,
  setProducerOrderStatus,
  STATUS_BADGE,
  STATUS_LABEL,
  timeOf,
  type OrderDetail,
} from '../lib/orders-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { CashConfirmationPanel } from './CashConfirmationPanel.js';
import { CommissionPanel } from './CommissionPanel.js';

/** Temps de préparation proposés au producteur (minutes) ; « demain » = 24 h. */
const PREP_CHOICES = [30, 60, 120, 240, 24 * 60];

/** US-PROD-009 (socle) · Ventes du producteur : commandes à préparer, expédier, livrer ; historique. */
export function ProducerOrdersScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const params = useParams({ strict: false }) as { id?: string };
  const q = useQuery({
    queryKey: ['producer', 'orders'],
    queryFn: getProducerOrders,
    staleTime: 0,
    refetchInterval: 30_000,
  });
  const [shipping, setShipping] = useState<string | null>(null);
  const [agent, setAgent] = useState('');
  const [agentPhone, setAgentPhone] = useState('');
  /** Commande dont le producteur saisit le code de livraison donné par l'acheteur. */
  const [codeFor, setCodeFor] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [eta, setEta] = useState('14h–16h');
  /** Réclamation de commission en cours de saisie (commande, motif). */
  const [claimDraft, setClaimDraft] = useState<{ id: string; reason: string } | null>(null);
  /** Commande dont le producteur choisit le temps de préparation. */
  const [prepFor, setPrepFor] = useState<string | null>(null);
  const act = useMutation({
    mutationFn: ({
      id,
      status,
      agentName,
      agentPhone,
      etaLabel,
      prepMinutes,
      deliveryCode,
    }: {
      id: string;
      status: 'preparing' | 'in_transit' | 'delivered';
      agentName?: string;
      agentPhone?: string;
      etaLabel?: string;
      prepMinutes?: number;
      deliveryCode?: string;
    }) =>
      setProducerOrderStatus(id, {
        status,
        ...(agentName ? { agentName } : {}),
        ...(agentPhone ? { agentPhone } : {}),
        ...(etaLabel ? { etaLabel } : {}),
        ...(prepMinutes ? { prepMinutes } : {}),
        ...(deliveryCode ? { deliveryCode } : {}),
      }),
    onError: (e) => {
      const err = e instanceof ApiError ? (e.body as { error?: string } | null)?.error : null;
      if (err === 'delivery_code_invalid' || err === 'delivery_code_required') {
        toast(t('porders.deliveryCodeInvalid'));
        return;
      }
      // ex. demande d'annulation arrivée entre-temps : on recharge pour l'afficher
      void qc.invalidateQueries({ queryKey: ['producer'] });
      toast(t('porders.actionFailed'));
    },
    onSuccess: (d) => {
      void qc.invalidateQueries({ queryKey: ['producer'] });
      setShipping(null);
      setCodeFor(null);
      setPrepFor(null);
      toast(t(`porders.toast.${d.status}`, { defaultValue: STATUS_LABEL[d.status] }));
    },
  });
  const cash = useMutation({
    mutationFn: (id: string) => confirmCash(id),
    onSuccess: (d) => {
      void qc.invalidateQueries({ queryKey: ['producer'] });
      toast(d.cash?.settled ? t('cash.settled') : t('cash.cashConfirmed'));
    },
    onError: () => toast(t('cash.confirmError')),
  });
  const receipt = useMutation({
    mutationFn: (o: OrderDetail) => downloadReceipt(o.id, 'producer', o.reference),
    onError: () => toast(t('cash.receiptError')),
  });
  const items = q.data ?? [];
  const active = items.filter((o) => o.active);
  const past = items.filter((o) => !o.active);
  // Rendu par appel direct (pas un composant déclaré ici) : sinon chaque rendu du parent
  // démonte les cartes et les champs de saisie perdent le focus à chaque frappe.
  const card = (o: OrderDetail) => {
    const mine = o.items.reduce((n, i) => n + i.lineTotalFcfa, 0);
    const highlighted = params.id === o.id;
    // La liste producteur ne renvoie que ses propres lignes : la première donne son identifiant.
    const meId = o.items[0]?.producerId;
    const myCash = o.cash?.producers.find((p) => p.id === meId);
    const canConfirmCash = !!myCash && !myCash.confirmedAt && CASH_CONFIRMABLE.includes(o.status);
    const showCash = !!o.cash && (highlighted || o.active || !o.cash.settled);
    // Paiement à la livraison : commande à valider en réglant la commission
    const toValidate = o.commission?.status === 'due' && o.status !== 'cancelled';
    return (
      <li
        key={o.id}
        className={`rounded-card bg-surface p-4 shadow-card ${highlighted ? 'ring-2 ring-primary' : ''}`}
      >
        <div className="flex items-start gap-3">
          <span
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-button bg-primary-soft text-2xl"
            aria-hidden
          >
            {o.items[0] ? (
              emojiFor({ name: o.items[0].productName, category: o.items[0].category })
            ) : (
              <Package size={22} strokeWidth={1.75} className="text-primary" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center justify-between gap-2 text-body font-bold">
              <span className="truncate">
                {o.items.map((i) => `${i.qtyKg} kg ${i.productName}`).join(', ')}
              </span>
              <span className="shrink-0 tabular-nums">{formatFcfa(mine, false)}</span>
            </p>
            <p className="text-caption text-ink-secondary">
              {o.buyer.name} · #{o.reference} · {relativeDate(o.createdAt)} {timeOf(o.createdAt)}
            </p>
            <p className="flex items-center gap-1 text-caption text-ink-secondary">
              {o.mode === 'delivery' ? (
                <>
                  <Truck size={14} strokeWidth={1.75} className="shrink-0" aria-hidden />
                  {`${t('porders.delivery')} · ${
                    toValidate
                      ? (o.deliveryZone ?? t('commission.hiddenAddress'))
                      : (o.address?.line ?? '')
                  }`}
                </>
              ) : (
                <>
                  <Store size={14} strokeWidth={1.75} className="shrink-0" aria-hidden />
                  {`${t('porders.pickup')} · ${o.kiosk?.name ?? ''}`}
                </>
              )}
            </p>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className={`rounded-pill px-2.5 py-1 text-badge ${STATUS_BADGE[o.status]}`}>
            {STATUS_LABEL[o.status]}
          </span>
          {o.cancelRequest ? (
            <span className="text-caption font-semibold text-destructive">
              {t('porders.cancelPending')}
            </span>
          ) : toValidate ? (
            <span className="text-caption font-semibold text-ink-secondary">
              {t('commission.toValidate')}
            </span>
          ) : o.status === 'confirmed' ? (
            <Button
              className="!w-auto !min-h-0 !px-4 !py-2 !text-caption"
              icon={<Package size={18} strokeWidth={2} />}
              onClick={() => setPrepFor(prepFor === o.id ? null : o.id)}
            >
              {t('porders.prepare')}
            </Button>
          ) : o.status === 'preparing' ? (
            <Button
              className="!w-auto !min-h-0 !px-4 !py-2 !text-caption"
              icon={<Truck size={18} strokeWidth={2} />}
              onClick={() => setShipping(shipping === o.id ? null : o.id)}
            >
              {o.mode === 'delivery' ? t('porders.ship') : t('porders.sendToKiosk')}
            </Button>
          ) : o.status === 'in_transit' && o.mode === 'delivery' ? (
            <Button
              className="!w-auto !min-h-0 !px-4 !py-2 !text-caption"
              icon={<Check size={18} strokeWidth={2} />}
              loading={act.isPending}
              onClick={() => {
                setCode('');
                setCodeFor(codeFor === o.id ? null : o.id);
              }}
            >
              {t('porders.delivered')}
            </Button>
          ) : o.status === 'in_transit' ? (
            <span className="text-caption text-ink-secondary">{t('porders.awaitKiosk')}</span>
          ) : null}
        </div>
        {o.cancelRequest ? (
          <p className="mt-3 flex items-start gap-1.5 rounded-card bg-destructive-soft px-3 py-2 text-caption text-destructive">
            <Pause size={14} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden />
            {t('porders.cancelPendingHint')}
          </p>
        ) : null}
        {prepFor === o.id && o.status === 'confirmed' && !o.cancelRequest ? (
          <div className="mt-3 rounded-card bg-bg p-3">
            <p className="text-caption font-bold">{t('porders.prepTime')}</p>
            <p className="text-caption text-ink-secondary">{t('porders.prepHint')}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {PREP_CHOICES.map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={act.isPending}
                  className="min-h-[40px] rounded-pill border border-black/10 bg-surface px-4 text-caption font-semibold disabled:opacity-50"
                  onClick={() => act.mutate({ id: o.id, status: 'preparing', prepMinutes: m })}
                >
                  {m >= 24 * 60
                    ? t('porders.prepTomorrow')
                    : m >= 60
                      ? t('porders.prepHours', { n: m / 60 })
                      : t('porders.prepMinutes', { n: m })}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {o.status === 'preparing' && o.readyBy ? (
          <p className="mt-2 text-caption text-ink-secondary">
            {t('track.hint.preparingUntil', { time: readyLabel(o.readyBy) })}
          </p>
        ) : null}
        {shipping === o.id && !o.cancelRequest ? (
          <div className="mt-3 rounded-card bg-bg p-3">
            {o.mode === 'delivery' ? (
              <>
                <label className="block text-caption font-bold">
                  {t('porders.agentName')}
                  <input
                    value={agent}
                    onChange={(e) => setAgent(e.target.value)}
                    placeholder="Abdou Ndiaye"
                    className="mt-1 w-full rounded-button border border-black/10 bg-surface px-3 py-2 text-body font-normal"
                  />
                </label>
                <label className="mt-2 block text-caption font-bold">
                  {t('porders.agentPhone')}
                  <input
                    value={agentPhone}
                    onChange={(e) => setAgentPhone(e.target.value)}
                    type="tel"
                    inputMode="tel"
                    autoComplete="off"
                    placeholder="77 123 45 67"
                    className="mt-1 w-full rounded-button border border-black/10 bg-surface px-3 py-2 text-body font-normal"
                  />
                  <span className="mt-1 block font-normal text-ink-secondary">
                    {t('porders.agentPhoneHint')}
                  </span>
                </label>
                <label className="mt-2 block text-caption font-bold">
                  {t('porders.eta')}
                  <input
                    value={eta}
                    onChange={(e) => setEta(e.target.value)}
                    className="mt-1 w-full rounded-button border border-black/10 bg-surface px-3 py-2 text-body font-normal"
                  />
                </label>
              </>
            ) : (
              <p className="text-caption text-ink-secondary">
                {t('porders.sendToKioskHint', { name: o.kiosk?.name ?? '' })}
              </p>
            )}
            <Button
              className="mt-3"
              icon={<Truck size={18} strokeWidth={2} />}
              loading={act.isPending}
              onClick={() =>
                act.mutate({
                  id: o.id,
                  status: 'in_transit',
                  ...(o.mode === 'delivery' && agent.trim() ? { agentName: agent.trim() } : {}),
                  ...(o.mode === 'delivery' && agent.trim() && agentPhone.trim()
                    ? { agentPhone: toE164Senegal(agentPhone) }
                    : {}),
                  ...(o.mode === 'delivery' && eta.trim() ? { etaLabel: eta.trim() } : {}),
                })
              }
            >
              {t('porders.confirmShip')}
            </Button>
          </div>
        ) : null}
        {codeFor === o.id && o.status === 'in_transit' && o.mode === 'delivery' ? (
          <div className="mt-3 rounded-card bg-bg p-3">
            <label className="block text-caption font-bold">
              {t('porders.deliveryCode')}
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="0000"
                aria-describedby={`code-hint-${o.id}`}
                className="mt-1 w-full rounded-button border border-black/10 bg-surface px-3 py-2 text-center font-mono text-h3 tracking-[0.4em]"
              />
            </label>
            <p id={`code-hint-${o.id}`} className="mt-1 text-caption text-ink-secondary">
              {t('porders.deliveryCodeHint')}
            </p>
            <Button
              className="mt-3"
              icon={<Check size={18} strokeWidth={2} />}
              disabled={code.length !== 4}
              loading={act.isPending}
              onClick={() => act.mutate({ id: o.id, status: 'delivered', deliveryCode: code })}
            >
              {t('porders.confirmDelivered')}
            </Button>
          </div>
        ) : null}
        <CommissionPanel
          order={o}
          draft={claimDraft?.id === o.id ? claimDraft.reason : null}
          onDraft={(reason) => setClaimDraft(reason === null ? null : { id: o.id, reason })}
        />
        {showCash && !toValidate ? (
          <CashConfirmationPanel order={o} viewer="producer" embedded className="mt-3">
            {canConfirmCash ? (
              <>
                <p className="mt-3 text-caption text-ink-secondary">{t('cash.producerHint')}</p>
                <Button
                  className="mt-2"
                  loading={cash.isPending && cash.variables === o.id}
                  onClick={() => cash.mutate(o.id)}
                >
                  {t('cash.confirmCash')}
                </Button>
              </>
            ) : null}
          </CashConfirmationPanel>
        ) : null}
        {hasReceipt(o.status) ? (
          <button
            type="button"
            className="mt-3 text-caption font-bold text-primary disabled:opacity-50"
            disabled={receipt.isPending && receipt.variables?.id === o.id}
            onClick={() => receipt.mutate(o)}
          >
            {t('cash.downloadReceipt')}
          </button>
        ) : null}
      </li>
    );
  };
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top">
      <ScreenHeader
        title={t('porders.title')}
        onBack={() => void navigate({ to: '/home' })}
        right={
          <button
            type="button"
            className="flex items-center gap-1 text-caption font-bold text-primary"
            onClick={() => void navigate({ to: '/producer/revenue' })}
          >
            <Coins size={16} strokeWidth={1.75} aria-hidden />
            {t('revenue.title')}
          </button>
        }
      />
      {q.data && items.length === 0 ? (
        <div className="mt-16 text-center text-ink-secondary">
          <ShoppingBasket size={40} strokeWidth={1.5} className="mx-auto" aria-hidden />
          <p className="mt-2 text-body">{t('porders.empty')}</p>
        </div>
      ) : (
        <>
          <h2 className="mt-4 text-caption font-bold uppercase tracking-wide text-ink-secondary">
            {t('porders.active', { n: active.length })}
          </h2>
          <ul className="mt-2 flex flex-col gap-cardgap">{active.map((o) => card(o))}</ul>
          {past.length ? (
            <>
              <h2 className="mt-6 text-caption font-bold uppercase tracking-wide text-ink-secondary">
                {t('porders.history')}
              </h2>
              <ul className="mt-2 flex flex-col gap-cardgap pb-4">{past.map((o) => card(o))}</ul>
            </>
          ) : (
            <div className="pb-4" />
          )}
        </>
      )}
      <ProducerTabBar />
    </main>
  );
}
