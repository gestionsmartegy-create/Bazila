import {
  Check,
  CircleAlert,
  CircleCheck,
  Clock,
  Handshake,
  Hourglass,
  MapPin,
  Package,
  Phone,
  Sprout,
  Star,
  Store,
  Truck,
  X,
} from 'lucide-react';
import { formatFcfa, type OrderStatus } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { emojiFor } from '../lib/catalog-api.js';
import {
  cancelOrder,
  requestCancel,
  CASH_CONFIRMABLE,
  confirmReceipt,
  downloadReceipt,
  getOrder,
  hasReceipt,
  METHOD_LABEL,
  STATUS_LABEL,
  readyLabel,
  timeOf,
  type OrderDetail,
} from '../lib/orders-api.js';
import { getMyDispute, openDispute } from '../lib/admin-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { BrandMark } from './BrandMark.js';
import { brandOf } from './payment-brand.js';
import { CashConfirmationPanel } from './CashConfirmationPanel.js';

const DELIVERY_STEPS: OrderStatus[] = ['confirmed', 'preparing', 'in_transit', 'delivered'];
const PICKUP_STEPS: OrderStatus[] = [
  'confirmed',
  'preparing',
  'in_transit',
  'ready_for_pickup',
  'picked_up',
];
const RANK: Record<OrderStatus, number> = {
  pending_payment: 0,
  confirmed: 1,
  preparing: 2,
  in_transit: 3,
  ready_for_pickup: 4,
  delivered: 5,
  picked_up: 5,
  cancelled: -1,
  disputed: 6,
};

function useQr(text: string | null) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!text) return;
    let alive = true;
    void QRCode.toDataURL(text, {
      margin: 1,
      width: 240,
      color: { dark: '#111111', light: '#FFFFFF' },
    })
      .then((s) => alive && setSrc(s))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [text]);
  return src;
}

/** US-ACH-008 (livraison) et US-ACH-009 (retrait) · Suivi d'une commande : hero, timeline, agent ou kiosque, code de retrait. */
export function OrderTrackingScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { id } = useParams({ strict: false }) as { id: string };
  const q = useQuery({
    queryKey: ['orders', 'detail', id],
    queryFn: () => getOrder(id),
    refetchInterval: (query) => (query.state.data?.active ? 20_000 : false),
  });
  const cancel = useMutation({
    mutationFn: () => cancelOrder(id),
    onSuccess: (d) => {
      qc.setQueryData(['orders', 'detail', id], d);
      void qc.invalidateQueries({ queryKey: ['orders'] });
      toast(t('track.cancelled'));
    },
  });
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const ask = useMutation({
    mutationFn: () => requestCancel(id, reason.trim()),
    onSuccess: (d) => {
      qc.setQueryData(['orders', 'detail', id], d);
      setAsking(false);
      toast(d.status === 'cancelled' ? t('track.cancelledRefund') : t('track.cancelRequested'));
    },
    onError: () => toast(t('track.cancelRequestError')),
  });
  const confirm = useMutation({
    mutationFn: () => confirmReceipt(id),
    onSuccess: (d) => {
      qc.setQueryData(['orders', 'detail', id], d);
      void qc.invalidateQueries({ queryKey: ['orders'] });
      toast(d.cash?.settled ? t('cash.settled') : t('cash.receiptConfirmed'));
    },
    onError: () => toast(t('cash.confirmError')),
  });
  const receipt = useMutation({
    mutationFn: (ref: string) => downloadReceipt(id, 'buyer', ref),
    onError: () => toast(t('cash.receiptError')),
  });
  const dispute = useQuery({
    queryKey: ['orders', 'dispute', id],
    queryFn: () => getMyDispute(id),
    staleTime: 0,
  });
  const [disputing, setDisputing] = useState(false);
  const [dType, setDType] = useState<'quality' | 'quantity' | 'payment' | 'other'>('quality');
  const [dText, setDText] = useState('');
  const open = useMutation({
    mutationFn: () => openDispute(id, { type: dType, description: dText.trim() }),
    onSuccess: () => {
      setDisputing(false);
      void qc.invalidateQueries({ queryKey: ['orders'] });
      toast(t('track.disputeOpened'));
    },
    onError: () => toast(t('track.disputeError')),
  });
  const o = q.data;
  const qr = useQr(o && o.mode === 'pickup' ? o.reference : null);
  if (!o) return <main className="h-full bg-bg" />;
  const steps = o.mode === 'delivery' ? DELIVERY_STEPS : PICKUP_STEPS;
  const rank = RANK[o.status];
  const eventAt = (s: OrderStatus) => o.events.find((e) => e.status === s)?.at ?? null;
  const first = o.items[0];
  const subtitle =
    o.mode === 'pickup' && first
      ? `${first.productName} · ${first.qtyKg} kg`
      : `${t('track.items', { n: o.itemCount })} · ${formatFcfa(o.totalFcfa)}`;
  const hero = heroFor(o, t);
  const mapsUrl = o.kiosk ? `https://maps.google.com/?q=${o.kiosk.lat},${o.kiosk.lng}` : null;

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg safe-top safe-bottom">
      <div className="bg-surface px-page pb-3">
        <ScreenHeader
          title={
            o.mode === 'pickup'
              ? t('track.titlePickup', { ref: o.reference })
              : t('track.title', { ref: o.reference })
          }
          onBack={() => void navigate({ to: '/orders' })}
        />
        <p className="text-caption text-ink-secondary">{subtitle}</p>
      </div>

      <section
        className={`mx-page mt-4 rounded-card px-5 py-5 text-white shadow-card ${o.status === 'cancelled' ? 'bg-ink' : o.status === 'pending_payment' ? 'bg-gold' : 'bg-primary-dark'}`}
      >
        {o.mode === 'pickup' && o.active ? (
          <div className="flex items-center gap-4">
            <span
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-button bg-white/15 text-3xl"
              aria-hidden
            >
              <hero.icon size={28} strokeWidth={1.75} />
            </span>
            <div className="min-w-0">
              <p className="text-caption text-white/80">{hero.kicker}</p>
              <p className="text-title1 leading-tight">{hero.title}</p>
              <p className="text-caption text-white/80">{hero.sub}</p>
            </div>
          </div>
        ) : (
          <div className="text-center">
            <hero.icon size={40} strokeWidth={1.5} className="mx-auto" aria-hidden />
            <p className="mt-2 text-title1">{hero.title}</p>
            <p className="text-caption text-white/80">{hero.sub}</p>
          </div>
        )}
      </section>

      {o.status === 'pending_payment' ? (
        <div className="mx-page mt-3">
          <Button
            icon={<BrandMark method={o.paymentMethod} small />}
            className={brandOf(o.paymentMethod).ctaClass}
            onClick={() => void navigate({ to: '/orders/$id/payment', params: { id } })}
          >
            {t('track.payNow', { name: brandOf(o.paymentMethod).label })}
          </Button>
        </div>
      ) : null}

      <section className="mx-page mt-4 rounded-card bg-surface p-4 shadow-card">
        <h2 className="text-body font-bold">
          {o.mode === 'pickup' ? t('track.steps') : t('track.deliverySteps')}
        </h2>
        <ol className="mt-3">
          {steps.map((s, i) => {
            const done = rank >= RANK[s] && o.status !== 'cancelled';
            const current = o.status === s;
            const at = eventAt(s);
            const last = i === steps.length - 1;
            return (
              <li key={s} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-pill text-caption ${done ? (current && s === 'ready_for_pickup' ? 'bg-gold text-white' : 'bg-primary-soft text-primary') : 'bg-bg text-ink-secondary'}`}
                    aria-hidden
                  >
                    {done ? (
                      current && !last ? (
                        '●'
                      ) : (
                        <Check size={16} strokeWidth={2.5} />
                      )
                    ) : (
                      <Clock size={16} strokeWidth={1.75} />
                    )}
                  </span>
                  {!last ? (
                    <span
                      className={`my-1 w-0.5 flex-1 ${done && rank > RANK[s] ? 'bg-primary' : 'bg-black/10'}`}
                      aria-hidden
                    />
                  ) : null}
                </div>
                <div className="pb-4">
                  <p
                    className={`text-body ${current ? 'font-bold' : done ? 'font-semibold' : 'text-ink-secondary'}`}
                  >
                    {t(`track.step.${o.mode}.${s}`)}
                  </p>
                  <p
                    className={`text-caption ${current && s === 'ready_for_pickup' ? 'font-semibold text-gold' : 'text-ink-secondary'}`}
                  >
                    {at ? `${timeOf(at)}` : stepHint(o, s, t)}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
        {o.status === 'cancelled' ? (
          <p className="rounded-card bg-destructive-soft px-3 py-2 text-caption text-destructive">
            {t('track.cancelledAt', { t: timeOf(eventAt('cancelled') ?? o.createdAt) })}
          </p>
        ) : null}
      </section>

      {o.producers.length > 1 && o.status !== 'cancelled' && o.status !== 'pending_payment' ? (
        <section className="mx-page mt-3 rounded-card bg-surface p-4 shadow-card">
          <h2 className="text-body font-bold">{t('track.byProducer')}</h2>
          <p className="mt-1 text-caption text-ink-secondary">{t('track.byProducerHint')}</p>
          <ul className="mt-3 flex flex-col gap-2">
            {o.producers.map((p) => {
              const st = p.status ?? o.status;
              const finished = st === 'delivered' || st === 'picked_up';
              return (
                <li key={p.id} className="flex items-center gap-3">
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-pill text-caption ${finished ? 'bg-primary-soft text-primary' : 'bg-bg text-ink-secondary'}`}
                    aria-hidden
                  >
                    {finished ? (
                      <Check size={16} strokeWidth={2.5} />
                    ) : (
                      <Sprout size={16} strokeWidth={1.75} />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-semibold">{p.name}</span>
                    <span className="block text-caption text-ink-secondary">
                      {t(`track.step.${o.mode}.${st}`, { defaultValue: t(`orders.status.${st}`) })}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {o.mode === 'delivery' &&
      o.deliveryCode &&
      ['confirmed', 'preparing', 'in_transit'].includes(o.status) ? (
        <section className="mx-page mt-3 flex items-center gap-3 rounded-card bg-surface px-4 py-3 shadow-card">
          <div className="min-w-0 flex-1">
            <p className="text-caption font-bold text-ink-secondary">{t('track.deliveryCode')}</p>
            <p className="text-caption text-ink-secondary">{t('track.deliveryCodeHint')}</p>
          </div>
          <p
            className="font-mono text-title2 font-bold tracking-[0.3em] tabular-nums"
            aria-label={`${t('track.deliveryCode')} ${o.deliveryCode.split('').join(' ')}`}
          >
            {o.deliveryCode}
          </p>
        </section>
      ) : null}

      {o.mode === 'delivery' && o.agent ? (
        <section className="mx-page mt-3 flex items-center gap-3 rounded-card bg-surface px-4 py-3 shadow-card">
          <span
            className="flex h-11 w-11 items-center justify-center rounded-pill bg-info-soft text-title2 text-info"
            aria-hidden
          >
            {o.agent.name.charAt(0)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-body font-bold">{o.agent.name}</p>
            <p className="text-caption text-ink-secondary">{t('track.agent')}</p>
          </div>
          {o.agent.phone ? (
            <a
              href={`tel:${o.agent.phone}`}
              aria-label={t('track.call')}
              className="flex h-11 w-11 items-center justify-center rounded-pill bg-primary-soft text-primary-dark"
            >
              <Phone size={20} strokeWidth={1.75} aria-hidden />
            </a>
          ) : null}
        </section>
      ) : null}

      {o.mode === 'pickup' && o.kiosk ? (
        <>
          <section className="mx-page mt-3 rounded-card bg-surface p-4 shadow-card">
            <h2 className="flex items-center gap-1.5 text-caption font-bold text-ink-secondary">
              <Store size={16} strokeWidth={1.75} aria-hidden /> {t('track.kiosk')}
            </h2>
            <p className="mt-1 text-body font-bold">{o.kiosk.name}</p>
            <p className="text-caption text-ink-secondary">
              {o.kiosk.address} · {t('track.open', { h: o.kiosk.openingHours })}
            </p>
            <div className="mt-3 flex gap-2">
              {mapsUrl ? (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 rounded-button bg-primary-soft py-2.5 text-center text-caption font-bold text-primary-dark"
                >
                  <MapPin
                    size={16}
                    strokeWidth={1.75}
                    className="mr-1 inline align-[-3px]"
                    aria-hidden
                  />
                  {t('track.directions')}
                </a>
              ) : null}
              {o.kiosk.phone ? (
                <a
                  href={`tel:${o.kiosk.phone}`}
                  className="flex-1 rounded-button bg-bg py-2.5 text-center text-caption font-bold text-ink"
                >
                  <Phone
                    size={16}
                    strokeWidth={1.75}
                    className="mr-1 inline align-[-3px]"
                    aria-hidden
                  />
                  {t('track.call')}
                </a>
              ) : null}
            </div>
          </section>
          {o.status !== 'cancelled' && o.status !== 'picked_up' ? (
            <section className="mx-page mt-3 rounded-card bg-surface p-4 text-center shadow-card">
              <h2 className="text-body font-bold">{t('track.code')}</h2>
              <div className="mx-auto mt-3 flex h-[200px] w-[200px] items-center justify-center rounded-card bg-bg">
                {qr ? (
                  <img
                    src={qr}
                    alt={t('track.qrAlt', { ref: o.reference })}
                    className="h-[184px] w-[184px]"
                  />
                ) : null}
              </div>
              <p className="mt-3 text-display tracking-[0.2em]">{o.reference}</p>
              <p className="text-caption text-ink-secondary">{t('track.showCode')}</p>
            </section>
          ) : null}
        </>
      ) : null}

      <section className="mx-page mt-3 rounded-card bg-surface p-4 shadow-card">
        <h2 className="text-caption font-bold uppercase tracking-wide text-ink-secondary">
          {t('track.summary')}
        </h2>
        <ul className="mt-2 divide-y divide-black/5">
          {o.items.map((it) => (
            <li key={it.id} className="flex items-center gap-2 py-2">
              <span aria-hidden>{emojiFor({ name: it.productName, category: it.category })}</span>
              <span className="flex-1 text-body">
                {it.productName}{' '}
                <span className="text-caption text-ink-secondary">
                  · {it.qtyKg} kg × {formatFcfa(it.unitPricePerKg)}
                </span>
                {it.negotiated ? (
                  <Handshake
                    size={14}
                    strokeWidth={1.75}
                    className="ml-1 inline text-primary-dark"
                    aria-label={t('cart.negotiatedShort', { defaultValue: 'Négocié' })}
                  />
                ) : null}
              </span>
              <span className="text-body font-bold tabular-nums">
                {formatFcfa(it.lineTotalFcfa, false)}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex justify-between text-caption text-ink-secondary">
          <span>
            {o.deliveryZone
              ? t('cart.deliveryFeeZone', { zone: o.deliveryZone })
              : t('cart.deliveryFee')}
          </span>
          <span>
            {o.deliveryFeeToAgree
              ? t('cart.toAgree')
              : o.deliveryFeeFcfa
                ? formatFcfa(o.deliveryFeeFcfa)
                : t('cart.free')}
          </span>
        </div>
        <div className="mt-1 flex justify-between text-body font-bold">
          <span>{t('cart.total')}</span>
          <span>{formatFcfa(o.totalFcfa)}</span>
        </div>
        <p className="mt-1 text-caption text-ink-secondary">
          {METHOD_LABEL[o.paymentMethod]} · {STATUS_LABEL[o.status]}
        </p>
      </section>

      {o.cash && o.status === 'confirmed' && o.cash.producers.some((p) => p.validated === false) ? (
        <p className="mx-page mt-3 rounded-card bg-gold-soft px-3 py-2 text-caption" role="status">
          {t('cash.awaitingProducer')}
        </p>
      ) : null}
      {o.cash ? (
        <CashConfirmationPanel order={o} viewer="buyer" className="mx-page mt-3">
          {!o.cash.buyerConfirmedAt && CASH_CONFIRMABLE.includes(o.status) ? (
            <>
              <p className="mt-3 text-caption text-ink-secondary">{t('cash.buyerHint')}</p>
              <Button className="mt-2" loading={confirm.isPending} onClick={() => confirm.mutate()}>
                {t('cash.confirmReceipt')}
              </Button>
            </>
          ) : null}
        </CashConfirmationPanel>
      ) : null}

      {hasReceipt(o.status) ? (
        <div className="mx-page mt-3">
          <Button
            variant="secondary"
            loading={receipt.isPending}
            onClick={() => receipt.mutate(o.reference)}
          >
            {t('cash.downloadReceipt')}
          </Button>
        </div>
      ) : null}

      {o.status === 'delivered' || o.status === 'picked_up' ? (
        <div className="mx-page mt-4">
          <Button
            icon={<Star size={18} strokeWidth={2} />}
            className="!bg-gold"
            onClick={() => void navigate({ to: '/orders/$id/review', params: { id } })}
          >
            {t('track.rate')}
          </Button>
        </div>
      ) : null}
      {dispute.data?.dispute && dispute.data.dispute.status !== 'resolved' ? (
        <section className="mx-page mt-3 rounded-card bg-destructive-soft px-4 py-3 text-caption text-destructive">
          <strong>{t('track.disputeBanner', { ref: dispute.data.dispute.reference })}</strong> ·{' '}
          {dispute.data.dispute.typeLabel}
          {dispute.data.dispute.adminNote ? (
            <span className="block text-ink">{dispute.data.dispute.adminNote}</span>
          ) : null}
        </section>
      ) : dispute.data?.dispute?.status === 'resolved' ? (
        <section className="mx-page mt-3 rounded-card bg-primary-soft px-4 py-3 text-caption text-primary-dark">
          {t('track.disputeResolved', { ref: dispute.data.dispute.reference })}{' '}
          {dispute.data.dispute.resolution === 'rejected'
            ? t('track.disputeNoRefund')
            : t('track.disputeRefund', { amount: formatFcfa(dispute.data.dispute.refundFcfa) })}
        </section>
      ) : null}
      {dispute.data?.canOpen ? (
        <div className="mx-page mt-3">
          <Button
            variant="secondary"
            icon={<CircleAlert size={18} strokeWidth={1.75} />}
            onClick={() => setDisputing(true)}
          >
            {t('track.report')}
          </Button>
        </div>
      ) : null}
      {disputing ? (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/40"
          role="presentation"
          onClick={() => setDisputing(false)}
        >
          <section
            role="dialog"
            aria-modal="true"
            className="w-full rounded-t-[28px] bg-surface px-page pt-5 safe-bottom"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-title2">{t('track.reportTitle')}</h2>
            <p className="text-caption text-ink-secondary">{t('track.reportHint')}</p>
            <div
              className="mt-3 flex flex-wrap gap-2"
              role="radiogroup"
              aria-label={t('track.reportType')}
            >
              {(['quality', 'quantity', 'payment', 'other'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={dType === k}
                  onClick={() => setDType(k)}
                  className={`rounded-pill px-3 py-1.5 text-caption font-semibold ${dType === k ? 'bg-destructive text-white' : 'bg-bg text-ink'}`}
                >
                  {t(`track.disputeType.${k}`)}
                </button>
              ))}
            </div>
            <textarea
              value={dText}
              onChange={(e) => setDText(e.target.value.slice(0, 600))}
              rows={3}
              placeholder={t('track.reportPlaceholder')}
              aria-label={t('track.reportDescription')}
              className="mt-3 w-full rounded-card border border-black/10 bg-bg px-3 py-2 text-body"
            />
            <div className="mt-4 flex flex-col gap-2 pb-4">
              <Button
                variant="destructive"
                disabled={dText.trim().length < 10}
                loading={open.isPending}
                onClick={() => open.mutate()}
              >
                {t('track.reportSend')}
              </Button>
              <Button variant="ghost" onClick={() => setDisputing(false)}>
                {t('common.cancel')}
              </Button>
            </div>
          </section>
        </div>
      ) : null}
      {o.refund ? (
        <section className="mx-page mt-3 rounded-card bg-primary-soft px-4 py-3 text-caption text-primary-dark">
          {o.refund.status === 'refunded'
            ? t('track.refunded', {
                amount: formatFcfa(o.totalFcfa),
                ref: o.refund.ref ?? '',
              })
            : t('track.refundPending', { amount: formatFcfa(o.totalFcfa) })}
        </section>
      ) : null}
      {o.cancelRequest ? (
        <section className="mx-page mt-3 rounded-card bg-bg px-4 py-3 text-caption text-ink-secondary">
          {t('track.cancelRequestPending')}
        </section>
      ) : null}
      {o.status === 'pending_payment' || (o.status === 'confirmed' && !o.paidOnline) ? (
        <div className="mx-page mt-4 pb-4">
          <Button variant="destructive" loading={cancel.isPending} onClick={() => cancel.mutate()}>
            {t('track.cancel')}
          </Button>
        </div>
      ) : o.paidOnline &&
        !o.cancelRequest &&
        (o.status === 'confirmed' || o.status === 'preparing') ? (
        <div className="mx-page mt-4 pb-4">
          <Button variant="secondary" onClick={() => setAsking(true)}>
            {t('track.askCancel')}
          </Button>
        </div>
      ) : (
        <div className="pb-4" />
      )}
      {asking ? (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/40"
          role="presentation"
          onClick={() => setAsking(false)}
        >
          <section
            role="dialog"
            aria-modal="true"
            className="w-full rounded-t-[28px] bg-surface px-page pt-5 safe-bottom"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-title2">{t('track.askCancelTitle')}</h2>
            <p className="text-caption text-ink-secondary">
              {t('track.askCancelHint', { amount: formatFcfa(o.totalFcfa) })}
            </p>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value.slice(0, 500))}
              rows={3}
              placeholder={t('track.askCancelPlaceholder')}
              aria-label={t('track.askCancelTitle')}
              className="mt-3 w-full rounded-card border border-black/10 bg-bg px-3 py-2 text-body"
            />
            <div className="mt-4 flex flex-col gap-2 pb-4">
              <Button
                variant="destructive"
                disabled={reason.trim().length < 3}
                loading={ask.isPending}
                onClick={() => ask.mutate()}
              >
                {t('track.askCancelSend')}
              </Button>
              <Button variant="ghost" onClick={() => setAsking(false)}>
                {t('common.cancel')}
              </Button>
            </div>
          </section>
        </div>
      ) : null}
    </main>
  );
}

function heroFor(o: OrderDetail, t: TFunction) {
  if (o.status === 'cancelled')
    return { icon: X, kicker: '', title: t('track.hero.cancelled'), sub: '' };
  if (o.status === 'pending_payment')
    return {
      icon: Hourglass,
      kicker: '',
      title: t('track.hero.pending'),
      sub: t('track.hero.pendingSub'),
    };
  if (o.mode === 'pickup') {
    if (o.status === 'ready_for_pickup')
      return {
        icon: Store,
        kicker: t('track.hero.readyKicker'),
        title: t('track.hero.ready'),
        sub: `${o.kiosk?.name ?? ''}${o.kiosk?.distanceKm ? ` · ${o.kiosk.distanceKm} km` : ''}`,
      };
    if (o.status === 'picked_up')
      return {
        icon: CircleCheck,
        kicker: '',
        title: t('track.hero.pickedUp'),
        sub: o.deliveredAt ? timeOf(o.deliveredAt) : '',
      };
    return {
      icon: Truck,
      kicker: t('track.hero.etaKiosk'),
      title: o.etaLabel ?? t('track.hero.tomorrow'),
      sub: `${o.kiosk?.name ?? ''}${o.kiosk?.distanceKm ? ` · ${o.kiosk.distanceKm} km` : ''}`,
    };
  }
  if (o.status === 'delivered')
    return {
      icon: CircleCheck,
      kicker: '',
      title: t('track.hero.delivered'),
      sub: o.deliveredAt ? timeOf(o.deliveredAt) : '',
    };
  if (o.status === 'in_transit')
    return {
      icon: Truck,
      kicker: '',
      title: t('track.hero.inTransit'),
      sub: t('track.hero.eta', { eta: o.etaLabel ?? '24–48h' }),
    };
  if (o.status === 'preparing')
    return {
      icon: Package,
      kicker: '',
      title: t('track.hero.preparing'),
      // Temps de préparation annoncé par le producteur
      sub: o.readyBy
        ? t('track.hero.readyBy', { time: readyLabel(o.readyBy) })
        : t('track.hero.eta', { eta: o.etaLabel ?? '24–48h' }),
    };
  return {
    icon: CircleCheck,
    kicker: '',
    title: t('track.hero.confirmed'),
    sub: t('track.hero.eta', { eta: o.etaLabel ?? '24–48h' }),
  };
}
function stepHint(o: OrderDetail, s: OrderStatus, t: TFunction) {
  if (s === 'delivered' || s === 'ready_for_pickup')
    return t('track.estimated', { eta: o.etaLabel ?? '—' });
  if (s === 'preparing')
    return o.readyBy
      ? t('track.hint.preparingUntil', { time: readyLabel(o.readyBy) })
      : t('track.hint.preparing');
  if (s === 'in_transit')
    return o.mode === 'pickup' ? t('track.hint.toKiosk') : t('track.hint.inTransit');
  return '—';
}
