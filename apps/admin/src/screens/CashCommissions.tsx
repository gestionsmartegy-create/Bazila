import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  decideCommissionClaim,
  getCashCommissions,
  markCommissionRefunded,
  type AdminCashCommission,
  type CashCommissionStatus,
  type CashCommissionTab,
} from '../lib/admin-api';
import { useCan } from '../lib/auth';
import { dateTime, fcfa } from '../lib/format';
import {
  Badge,
  Button,
  Empty,
  ErrorNote,
  Kpi,
  Loading,
  PageHeader,
  Table,
  Tabs,
  useToast,
  type BadgeTone,
} from '../ui';

const STATUS: Record<CashCommissionStatus, { label: string; tone: BadgeTone }> = {
  due: { label: 'À régler', tone: 'amber' },
  paid: { label: 'Réglée', tone: 'green' },
  void: { label: 'Non validée', tone: 'grey' },
  claimed: { label: 'Réclamation', tone: 'coral' },
  to_refund: { label: 'À rembourser', tone: 'coral' },
  refunded: { label: 'Remboursée', tone: 'grey' },
};
const TABS: { value: CashCommissionTab; label: string }[] = [
  { value: 'reclamations', label: 'Réclamations' },
  { value: 'a_rembourser', label: 'À rembourser' },
  { value: 'en_attente', label: 'À régler' },
  { value: 'reglees', label: 'Réglées' },
  { value: 'toutes', label: 'Toutes' },
];

/**
 * Paiement à la livraison : chaque producteur règle la commission de sa part pour valider la
 * commande. L'équipe tranche les réclamations (livraison non effectuée) et suit les remboursements.
 */
export function CashCommissions() {
  const [tab, setTab] = useState<CashCommissionTab>('reclamations');
  const q = useQuery({
    queryKey: ['cash-commissions', tab],
    queryFn: () => getCashCommissions(tab),
  });
  const d = q.data;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Trésorerie"
        title="Commissions espèces"
        subtitle="Commission réglée par le producteur pour valider une commande payée à la livraison."
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Kpi value={d ? fcfa(d.totals.paidFcfa) : '—'} label="Commissions encaissées" />
        <Kpi
          tone="coral"
          value={d ? String(d.counts.reclamations) : '—'}
          label="Réclamations à trancher"
          onClick={() => setTab('reclamations')}
        />
        <Kpi
          tone="coral"
          value={d ? fcfa(d.totals.toRefundFcfa) : '—'}
          label="À rembourser aux producteurs"
          onClick={() => setTab('a_rembourser')}
        />
      </div>
      <Tabs
        label="Statut"
        value={tab}
        onChange={setTab}
        items={TABS.map((t) => ({ value: t.value, label: t.label, count: d?.counts[t.value] }))}
      />
      {q.error ? (
        <ErrorNote error={q.error} />
      ) : !d ? (
        <Loading />
      ) : d.items.length === 0 ? (
        <Empty title="Rien dans cet onglet." />
      ) : (
        <Table head={['Commande', 'Producteur', 'Commission', 'Statut', 'Détail', 'Action']}>
          {d.items.map((c) => (
            <Row key={c.id} c={c} />
          ))}
        </Table>
      )}
    </div>
  );
}

function Row({ c }: { c: AdminCashCommission }) {
  const can = useCan()('orders.manage');
  const toast = useToast();
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const [ref, setRef] = useState('');
  const refresh = () => qc.invalidateQueries({ queryKey: ['cash-commissions'] });
  const decide = useMutation({
    mutationFn: (approve: boolean) => decideCommissionClaim(c.id, approve, note.trim()),
    onSuccess: async (r) => {
      toast(
        r.status === 'to_refund'
          ? 'Réclamation acceptée : commission à rembourser.'
          : r.status === 'refunded'
            ? 'Réclamation acceptée : commission rendue sur le crédit du producteur.'
            : 'Réclamation refusée : le producteur est prévenu.',
      );
      await refresh();
    },
    onError: () => toast('La décision n’a pas pu être enregistrée.', 'err'),
  });
  const refund = useMutation({
    mutationFn: () => markCommissionRefunded(c.id, ref.trim()),
    onSuccess: async () => {
      toast('Remboursement enregistré : le producteur reçoit un SMS.');
      await refresh();
    },
    onError: () => toast('Le remboursement n’a pas pu être enregistré.', 'err'),
  });
  return (
    <tr>
      <td>
        <p className="font-medium">{c.reference}</p>
        <p className="text-ink-muted">{dateTime(c.createdAt)}</p>
      </td>
      <td>
        <p>{c.producer.name}</p>
        {c.producer.phone && <p className="text-ink-muted">{c.producer.phone}</p>}
      </td>
      <td className="font-semibold tabular-nums">{fcfa(c.amountFcfa)}</td>
      <td>
        <Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge>
      </td>
      <td className="max-w-72">
        {c.status === 'due' && <p>Échéance {dateTime(c.dueBy)}</p>}
        {c.paidAt && (
          <p className="text-ink-muted">
            Réglée le {dateTime(c.paidAt)}
            {c.paidVia
              ? ` · ${
                  c.paidVia === 'credit'
                    ? 'Crédit commission'
                    : c.paidVia === 'orange_money'
                      ? 'Orange Money'
                      : 'Wave'
                }`
              : ''}
          </p>
        )}
        {c.claimReason && <p className="mt-1">« {c.claimReason} »</p>}
        <p className="mt-1 text-ink-muted">
          {c.buyerConfirmedAt
            ? `Réception confirmée par l’acheteur le ${dateTime(c.buyerConfirmedAt)}`
            : 'Réception non confirmée par l’acheteur'}
        </p>
        {c.decisionNote && <p className="mt-1 text-ink-muted">Décision : {c.decisionNote}</p>}
        {c.refundRef && <p className="mt-1 text-ink-muted">Réf. {c.refundRef}</p>}
      </td>
      <td>
        {can && c.status === 'claimed' && (
          <div className="flex flex-col gap-2">
            <input
              aria-label="Message au producteur (facultatif)"
              placeholder="Message au producteur (facultatif)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="h-9 rounded-ctl border border-line bg-surface px-3 text-body"
            />
            <div className="flex gap-2">
              <Button
                variant="primary"
                disabled={decide.isPending}
                onClick={() => decide.mutate(true)}
              >
                Rembourser
              </Button>
              <Button disabled={decide.isPending} onClick={() => decide.mutate(false)}>
                Refuser
              </Button>
            </div>
          </div>
        )}
        {can && c.status === 'to_refund' && (
          <div className="flex flex-col gap-2">
            <input
              aria-label="Référence du remboursement"
              placeholder="Réf. Wave / Orange Money"
              value={ref}
              onChange={(e) => setRef(e.target.value)}
              className="h-9 rounded-ctl border border-line bg-surface px-3 text-body"
            />
            <Button
              variant="primary"
              disabled={ref.trim().length < 3 || refund.isPending}
              onClick={() => refund.mutate()}
            >
              Marquer remboursée
            </Button>
          </div>
        )}
      </td>
    </tr>
  );
}
