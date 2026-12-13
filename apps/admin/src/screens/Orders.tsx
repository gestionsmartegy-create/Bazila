import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useCan } from '../lib/auth';
import {
  getOrder,
  decideCancel,
  getOrders,
  markRefunded,
  reactivateOrder,
  type AdminOrder,
  type OrderPart,
  type OrderStatus,
  type OrderTab,
} from '../lib/admin-api';
import { dateTime, downloadCsv, fcfa, millions, num, time } from '../lib/format';
import {
  Badge,
  Button,
  Empty,
  ErrorNote,
  Kpi,
  Loading,
  Modal,
  PageHeader,
  SearchField,
  Table,
  Tabs,
  useToast,
  type BadgeTone,
} from '../ui';

export const STATUS: Record<OrderStatus, { label: string; tone: BadgeTone }> = {
  pending_payment: { label: 'À payer', tone: 'grey' },
  confirmed: { label: 'Confirmée', tone: 'lavender' },
  preparing: { label: 'En préparation', tone: 'amber' },
  in_transit: { label: 'En route', tone: 'amber' },
  ready_for_pickup: { label: 'Au kiosque', tone: 'lavender' },
  delivered: { label: 'Livrée', tone: 'green' },
  picked_up: { label: 'Retirée', tone: 'green' },
  cancelled: { label: 'Annulée', tone: 'grey' },
  disputed: { label: 'Litige', tone: 'coral' },
};
const METHOD: Record<string, string> = {
  wave: 'Wave',
  orange_money: 'Orange Money',
  free_money: 'Free Money',
  cash_on_delivery: 'À la livraison',
};
const MODE = { delivery: 'Livraison', pickup: 'Retrait kiosque' } as const;
const TABS: { value: OrderTab; label: string }[] = [
  { value: 'toutes', label: 'Toutes' },
  { value: 'en_cours', label: 'En cours' },
  { value: 'en_retard', label: 'En retard' },
  { value: 'a_payer', label: 'À payer' },
  { value: 'terminees', label: 'Terminées' },
  { value: 'annulees', label: 'Annulées' },
  { value: 'litiges', label: 'Litiges' },
  { value: 'annulation_demandee', label: 'Annulation demandée' },
  { value: 'a_rembourser', label: 'À rembourser' },
];

/** Avancement d'une commande à plusieurs producteurs : « 1/2 livrés ». */
function partsSummary(o: Pick<AdminOrder, 'producers' | 'mode'>) {
  if (o.producers.length < 2) return null;
  const done = o.producers.filter(
    (p) => p.status === 'delivered' || p.status === 'picked_up' || p.status === 'in_transit',
  ).length;
  return `${done}/${o.producers.length} producteurs ${o.mode === 'delivery' ? 'partis ou livrés' : 'partis'}`;
}

/** A04 · Commandes : suivi des commandes en cours, retards et avancement de chaque producteur. */
export function Orders() {
  const [tab, setTab] = useState<OrderTab>('toutes');
  const [period, setPeriod] = useState('30j');
  const [mode, setMode] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const r = useQuery({
    queryKey: ['orders', tab, period, mode, q],
    queryFn: () => getOrders({ tab, period, ...(mode ? { mode } : {}), ...(q ? { q } : {}) }),
    refetchInterval: 60_000,
  });
  const d = r.data;
  return (
    <>
      <PageHeader
        eyebrow="A04 · Opérations"
        title="Commandes"
        subtitle="Suivez chaque commande, repérez les retards et voyez où en est chaque producteur."
        actions={
          <Button
            disabled={!d?.items.length}
            onClick={() =>
              d &&
              downloadCsv(`commandes-${tab}-${period}.csv`, [
                [
                  'Référence',
                  'Acheteur',
                  'Producteurs',
                  'Mode',
                  'Paiement',
                  'Montant',
                  'Étape',
                  'Retard',
                  'Créée',
                ],
                ...d.items.map((o) => [
                  o.reference,
                  o.buyer.name,
                  o.producers.map((p) => `${p.name} (${STATUS[p.status].label})`).join(' ; '),
                  MODE[o.mode],
                  METHOD[o.paymentMethod] ?? o.paymentMethod,
                  o.totalFcfa,
                  STATUS[o.status].label,
                  o.late ?? '',
                  o.createdAt,
                ]),
              ])
            }
          >
            Exporter
          </Button>
        }
      />
      {r.error ? <ErrorNote error={r.error} /> : null}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi
          value={d ? num(d.kpis.ordersToday) : '—'}
          label="Commandes aujourd’hui"
          hint="Payées ou confirmées"
        />
        <Kpi
          tone="lavender"
          value={d ? millions(d.kpis.revenueTodayFcfa) : '—'}
          label="Montant aujourd’hui"
          hint="FCFA"
        />
        <Kpi
          tone="amber"
          value={d ? num(d.kpis.inProgress) : '—'}
          label="En cours"
          hint="Sur la période"
          onClick={() => setTab('en_cours')}
        />
        <Kpi
          tone="coral"
          value={d ? num(d.kpis.late) : '—'}
          label="En retard"
          hint="À relancer"
          onClick={() => setTab('en_retard')}
        />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Tabs
          label="Étape"
          value={tab}
          onChange={setTab}
          items={TABS.map((t) => ({
            value: t.value,
            label: d ? `${t.label} · ${d.counts[t.value]}` : t.label,
          }))}
        />
        <select
          aria-label="Mode"
          value={mode}
          onChange={(e) => setMode(e.target.value)}
          className="h-9 rounded-ctl border border-line bg-surface px-3 text-body"
        >
          <option value="">Livraison et retrait</option>
          <option value="delivery">Livraison</option>
          <option value="pickup">Retrait kiosque</option>
        </select>
        <select
          aria-label="Période"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
          className="h-9 rounded-ctl border border-line bg-surface px-3 text-body"
        >
          <option value="jour">Aujourd’hui</option>
          <option value="7j">7 jours</option>
          <option value="30j">30 jours</option>
          <option value="tout">Tout</option>
        </select>
      </div>
      <SearchField
        label="Rechercher une commande"
        placeholder="Référence (BZ-…), acheteur, producteur ou téléphone"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {!d ? (
        <Loading />
      ) : d.items.length === 0 ? (
        <Empty title="Aucune commande pour ces filtres.">
          Changez d’onglet, élargissez la période ou retirez la recherche.
        </Empty>
      ) : (
        <Table head={['Commande', 'Acheteur', 'Producteurs', 'Mode', 'Montant', 'Étape', 'Créée']}>
          {d.items.map((o) => (
            <tr
              key={o.id}
              tabIndex={0}
              className="cursor-pointer hover:bg-page"
              onClick={() => setOpen(o.id)}
              onKeyDown={(e) => e.key === 'Enter' && setOpen(o.id)}
            >
              <td>
                <p className="font-medium">{o.reference}</p>
                <p className="text-ink-muted">{METHOD[o.paymentMethod] ?? o.paymentMethod}</p>
              </td>
              <td>{o.buyer.name}</td>
              <td>
                <Parts parts={o.producers} />
                {partsSummary(o) && <p className="mt-1 text-ink-muted">{partsSummary(o)}</p>}
              </td>
              <td>{MODE[o.mode]}</td>
              <td className="font-semibold tabular-nums">{fcfa(o.totalFcfa)}</td>
              <td>
                <Badge tone={STATUS[o.status].tone}>{STATUS[o.status].label}</Badge>
                {o.cancelRequested && (
                  <p className="mt-1 text-[12px] font-semibold text-amber-ink">
                    Annulation demandée
                  </p>
                )}
                {o.refundStatus === 'to_refund' && (
                  <p className="mt-1 text-[12px] font-semibold text-coral-ink">À rembourser</p>
                )}
                {o.late && (
                  <p className="mt-1 text-[12px] font-semibold text-coral-ink">{o.late}</p>
                )}
              </td>
              <td className="tabular-nums">{dateTime(o.createdAt)}</td>
            </tr>
          ))}
        </Table>
      )}
      {d && (
        <p className="text-table">
          {d.total} commande{d.total > 1 ? 's' : ''} · cliquez une ligne pour voir le détail
        </p>
      )}
      {open && <OrderModal id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function Parts({ parts }: { parts: OrderPart[] }) {
  return (
    <ul className="flex flex-col gap-0.5">
      {parts.map((p) => (
        <li key={p.producerId} className="flex flex-wrap items-center gap-1.5">
          <span>{p.name}</span>
          {parts.length > 1 && <Badge tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Badge>}
        </li>
      ))}
    </ul>
  );
}

function OrderModal({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useQuery({ queryKey: ['order', id], queryFn: () => getOrder(id) });
  const o = q.data;
  const qc = useQueryClient();
  const toast = useToast();
  const can = useCan()('orders.manage');
  const [note, setNote] = useState('');
  const [ref, setRef] = useState('');
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ['orders'] });
    await qc.invalidateQueries({ queryKey: ['order', id] });
    await qc.invalidateQueries({ queryKey: ['inbox'] });
  };
  const decide = useMutation({
    mutationFn: (approve: boolean) => decideCancel(id, approve, note.trim() || undefined),
    onSuccess: async (_d, approve) => {
      toast(
        approve
          ? 'Annulation acceptée : remboursement à faire.'
          : 'Demande refusée : le client est prévenu.',
      );
      setNote('');
      await refresh();
    },
    onError: () => toast('La décision n’a pas pu être enregistrée.', 'err'),
  });
  const refund = useMutation({
    mutationFn: () => markRefunded(id, ref.trim()),
    onSuccess: async () => {
      toast('Remboursement enregistré : le client reçoit un SMS.');
      setRef('');
      await refresh();
    },
    onError: () => toast('Le remboursement n’a pas pu être enregistré.', 'err'),
  });
  const reactivate = useMutation({
    mutationFn: () => reactivateOrder(id),
    onSuccess: async () => {
      toast('Commande réactivée : les producteurs sont prévenus.');
      await qc.invalidateQueries({ queryKey: ['orders'] });
      await qc.invalidateQueries({ queryKey: ['order', id] });
    },
    onError: () => toast('La réactivation a échoué.', 'err'),
  });
  return (
    <Modal
      eyebrow="Commande"
      title={o ? `${o.reference} · ${STATUS[o.status].label}` : 'Commande'}
      onClose={onClose}
      footer={
        <Button variant="primary" className="min-w-40" onClick={onClose}>
          Fermer
        </Button>
      }
    >
      {q.error ? (
        <ErrorNote error={q.error} />
      ) : !o ? (
        <Loading />
      ) : (
        <div className="flex flex-col gap-4 pb-2 text-body">
          {o.cancelRequest && (
            <section className="rounded-card bg-amber px-4 py-3 text-amber-ink">
              <p className="font-semibold">
                Le client demande l’annulation ({dateTime(o.cancelRequest.at)}) · commande payée
              </p>
              {o.cancelRequest.reason && <p className="mt-1">« {o.cancelRequest.reason} »</p>}
              {can && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <input
                    aria-label="Message au client (facultatif)"
                    placeholder="Message au client (facultatif)"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={300}
                    className="h-9 min-w-64 flex-1 rounded-ctl border border-line bg-surface px-3 text-body text-ink"
                  />
                  <Button disabled={decide.isPending} onClick={() => decide.mutate(false)}>
                    Refuser
                  </Button>
                  <Button
                    variant="primary"
                    disabled={decide.isPending}
                    onClick={() => decide.mutate(true)}
                  >
                    Accepter l’annulation
                  </Button>
                </div>
              )}
            </section>
          )}
          {o.refund.status === 'to_refund' && (
            <section className="rounded-card bg-coral px-4 py-3 text-coral-ink">
              <p className="font-semibold">
                À rembourser : {fcfa(o.totalFcfa)} au {o.buyer.phone ?? 'client'} (
                {METHOD[o.paymentMethod] ?? o.paymentMethod})
              </p>
              <p className="mt-1">
                Faites le remboursement depuis le portail de l’opérateur, puis notez sa référence.
              </p>
              {can && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <input
                    aria-label="Référence du remboursement"
                    placeholder="Référence du remboursement (ex. MP…)"
                    value={ref}
                    onChange={(e) => setRef(e.target.value)}
                    maxLength={80}
                    className="h-9 min-w-64 flex-1 rounded-ctl border border-line bg-surface px-3 text-body text-ink"
                  />
                  <Button
                    variant="primary"
                    disabled={ref.trim().length < 3 || refund.isPending}
                    onClick={() => refund.mutate()}
                  >
                    Marquer comme remboursé
                  </Button>
                </div>
              )}
            </section>
          )}
          {o.refund.status === 'refunded' && (
            <p className="rounded-card bg-mint px-4 py-2 font-semibold text-mint-ink">
              Remboursé{o.refund.at ? ` le ${dateTime(o.refund.at)}` : ''}
              {o.refund.ref ? ` · réf. ${o.refund.ref}` : ''}
            </p>
          )}
          {o.paidAfterCancel && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-amber px-4 py-3 text-amber-ink">
              <p className="font-semibold">
                Annulée, mais le client a payé : réactivez-la pour qu’elle soit préparée et livrée.
              </p>
              {can && (
                <Button
                  variant="primary"
                  disabled={reactivate.isPending}
                  onClick={() => reactivate.mutate()}
                >
                  Réactiver la commande
                </Button>
              )}
            </div>
          )}
          {o.late && (
            <p className="rounded-card bg-coral px-4 py-2 font-semibold text-coral-ink">
              En retard : {o.late}
            </p>
          )}
          <div className="grid grid-cols-2 rounded-card border border-line text-table md:grid-cols-4">
            {[
              ['Montant', fcfa(o.totalFcfa)],
              [
                'Dont livraison',
                `${o.deliveryFeeToAgree ? 'à convenir' : fcfa(o.deliveryFeeFcfa)}${o.deliveryZone ? ` (${o.deliveryZone})` : ''}`,
              ],
              ['Commission', fcfa(o.commissionFcfa)],
              ['Paiement', METHOD[o.paymentMethod] ?? o.paymentMethod],
            ].map(([k, v]) => (
              <div key={k} className="p-3">
                <p className="text-ink-muted">{k}</p>
                <p className="font-semibold">{v}</p>
              </div>
            ))}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <section className="rounded-card border border-line p-4">
              <h3 className="text-h2">Acheteur</h3>
              <p className="mt-2">
                {o.buyer.name}
                {o.buyer.phone && <span className="text-ink-muted"> · {o.buyer.phone}</span>}
              </p>
              <h3 className="mt-4 text-h2">{MODE[o.mode]}</h3>
              {o.address ? (
                <p className="mt-2">
                  {o.address.line}
                  {o.address.landmark && (
                    <span className="block text-ink-muted">📍 {o.address.landmark}</span>
                  )}
                  {o.address.contactPhone && (
                    <span className="block text-ink-muted">Contact : {o.address.contactPhone}</span>
                  )}
                </p>
              ) : o.kiosk ? (
                <p className="mt-2">
                  {o.kiosk.name}
                  <span className="block text-ink-muted">{o.kiosk.address}</span>
                </p>
              ) : (
                <p className="mt-2 text-ink-muted">—</p>
              )}
              {o.agent && (
                <p className="mt-2 text-ink-muted">
                  Livreur : {o.agent.name}
                  {o.agent.phone ? ` · ${o.agent.phone}` : ''}
                </p>
              )}
            </section>
            <section className="rounded-card border border-line p-4">
              <h3 className="text-h2">Producteurs</h3>
              <ul className="mt-2 flex flex-col gap-3">
                {o.producers.map((p) => (
                  <li key={p.producerId}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{p.name}</span>
                      <Badge tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Badge>
                    </div>
                    <p className="text-table text-ink-muted">
                      {p.phone ?? ''} · {fcfa(p.totalFcfa)}
                    </p>
                    <ul className="mt-1 text-table">
                      {o.items
                        .filter((i) => i.producerId === p.producerId)
                        .map((i) => (
                          <li key={i.id}>
                            {i.qtyKg} kg · {i.productName} · {fcfa(i.lineTotalFcfa)}
                          </li>
                        ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </section>
          </div>
          <section className="rounded-card border border-line p-4">
            <h3 className="text-h2">Paiements</h3>
            <ul className="mt-2 flex flex-col gap-1 text-table">
              {o.payments.length === 0 && <li className="text-ink-muted">Aucun paiement.</li>}
              {o.payments.map((p) => (
                <li key={p.id}>
                  {dateTime(p.at)} · {p.provider} · {fcfa(p.amountFcfa)} · {p.status}
                  {p.providerRef ? ` · réf. ${p.providerRef}` : ''}
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded-card border border-line p-4">
            <h3 className="text-h2">Historique</h3>
            <ul className="mt-2 flex flex-col gap-1 text-table">
              {o.events.map((e, i) => (
                <li key={i}>
                  {time(e.at)} · {STATUS[e.status].label}
                  {e.note ? ` · ${e.note}` : ''}
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </Modal>
  );
}
