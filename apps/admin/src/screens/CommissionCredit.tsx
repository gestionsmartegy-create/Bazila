import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  adjustCommissionCredit,
  getCommissionCreditDetail,
  getCommissionCredits,
  type AdminCreditBalance,
  type CreditEntryKind,
} from '../lib/admin-api';
import { ApiError } from '../lib/api';
import { useCan } from '../lib/auth';
import { dateTime, fcfa } from '../lib/format';
import {
  Badge,
  Button,
  Empty,
  ErrorNote,
  Kpi,
  Loading,
  Modal,
  PageHeader,
  Table,
  useToast,
  type BadgeTone,
} from '../ui';

const KIND: Record<CreditEntryKind, { label: string; tone: BadgeTone }> = {
  topup: { label: 'Recharge', tone: 'green' },
  debit: { label: 'Commission prélevée', tone: 'grey' },
  refund: { label: 'Commission rendue', tone: 'amber' },
  adjustment: { label: 'Ajustement', tone: 'coral' },
};
const TOPUP: Record<string, string> = {
  pending: 'En attente',
  succeeded: 'Reçue',
  failed: 'Échouée',
  cancelled: 'Annulée',
};
const signed = (n: number) => `${n > 0 ? '+' : '−'}${fcfa(Math.abs(n))}`;

/**
 * Crédit commission prépayé des producteurs : soldes, historique des mouvements et ajustement
 * manuel (motif obligatoire, inscrit au journal d'audit). Le crédit n'est pas remboursable.
 */
export function CommissionCredit() {
  const q = useQuery({ queryKey: ['commission-credit'], queryFn: getCommissionCredits });
  const [open, setOpen] = useState<AdminCreditBalance | null>(null);
  const d = q.data;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Trésorerie"
        title="Crédit commission"
        subtitle="Crédit prépayé par les producteurs, prélevé à chaque commande payée à la livraison. Non remboursable."
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Kpi value={d ? fcfa(d.totalFcfa) : '—'} label="Crédit total disponible" />
        <Kpi value={d ? String(d.items.length) : '—'} label="Producteurs avec un crédit" />
      </div>
      {q.error ? (
        <ErrorNote error={q.error} />
      ) : !d ? (
        <Loading />
      ) : d.items.length === 0 ? (
        <Empty title="Aucun producteur n’a encore rechargé de crédit." />
      ) : (
        <Table head={['Producteur', 'Solde', 'Dernier mouvement', '']}>
          {d.items.map((b) => (
            <tr key={b.producerId}>
              <td>
                <p className="font-medium">{b.name}</p>
                {b.phone && <p className="text-ink-muted">{b.phone}</p>}
              </td>
              <td className="font-semibold tabular-nums">{fcfa(b.balanceFcfa)}</td>
              <td className="text-ink-muted">{dateTime(b.lastAt)}</td>
              <td>
                <Button onClick={() => setOpen(b)}>Historique</Button>
              </td>
            </tr>
          ))}
        </Table>
      )}
      {open && <Detail producer={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Detail({ producer, onClose }: { producer: AdminCreditBalance; onClose: () => void }) {
  const canAdjust = useCan()('payouts.approve');
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['commission-credit', producer.producerId],
    queryFn: () => getCommissionCreditDetail(producer.producerId),
  });
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const value = Number(amount.replace(/\s/g, ''));
  const valid = Number.isInteger(value) && value !== 0 && reason.trim().length >= 5;
  const adjust = useMutation({
    mutationFn: () => adjustCommissionCredit(producer.producerId, value, reason.trim()),
    onSuccess: async (r) => {
      toast(`Ajustement enregistré. Nouveau solde : ${fcfa(r.balanceFcfa)}.`);
      setAmount('');
      setReason('');
      await qc.invalidateQueries({ queryKey: ['commission-credit'] });
    },
    onError: (e) =>
      toast(
        e instanceof ApiError && e.body?.error === 'credit_insufficient'
          ? 'Le solde ne peut pas devenir négatif.'
          : 'L’ajustement n’a pas pu être enregistré.',
        'err',
      ),
  });
  const d = q.data;
  return (
    <Modal eyebrow="Crédit commission" title={producer.name} onClose={onClose}>
      {q.error ? (
        <ErrorNote error={q.error} />
      ) : !d ? (
        <Loading />
      ) : (
        <div className="flex flex-col gap-5">
          <p className="text-body">
            Solde : <strong className="tabular-nums">{fcfa(d.balanceFcfa)}</strong>
          </p>
          {canAdjust && (
            <div className="flex flex-col gap-2 rounded-ctl border border-line p-3">
              <p className="font-medium">Ajustement manuel</p>
              <p className="text-ink-muted">
                Montant positif pour ajouter, négatif pour retirer. Motif obligatoire, enregistré au
                journal d’audit et visible par le producteur.
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  aria-label="Montant en FCFA"
                  placeholder="Montant (ex. 500 ou -500)"
                  inputMode="numeric"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(/[^\d\s-]/g, ''))}
                  className="h-9 w-48 rounded-ctl border border-line bg-surface px-3 text-body"
                />
                <input
                  aria-label="Motif"
                  placeholder="Motif (5 caractères minimum)"
                  value={reason}
                  maxLength={300}
                  onChange={(e) => setReason(e.target.value)}
                  className="h-9 min-w-64 flex-1 rounded-ctl border border-line bg-surface px-3 text-body"
                />
                <Button
                  variant="primary"
                  disabled={!valid || adjust.isPending}
                  onClick={() => adjust.mutate()}
                >
                  Enregistrer
                </Button>
              </div>
            </div>
          )}
          {d.entries.length === 0 ? (
            <Empty title="Aucun mouvement." />
          ) : (
            <Table head={['Date', 'Mouvement', 'Montant', 'Détail']}>
              {d.entries.map((e) => (
                <tr key={e.id}>
                  <td className="text-ink-muted">{dateTime(e.createdAt)}</td>
                  <td>
                    <Badge tone={KIND[e.kind].tone}>{KIND[e.kind].label}</Badge>
                  </td>
                  <td className="font-semibold tabular-nums">{signed(e.amountFcfa)}</td>
                  <td className="max-w-72">
                    {e.note}
                    {e.by && <p className="text-ink-muted">par {e.by}</p>}
                  </td>
                </tr>
              ))}
            </Table>
          )}
          {d.topups.length > 0 && (
            <Table head={['Recharge', 'Montant', 'Opérateur', 'Statut']}>
              {d.topups.map((t) => (
                <tr key={t.id}>
                  <td className="text-ink-muted">{dateTime(t.createdAt)}</td>
                  <td className="tabular-nums">{fcfa(t.amountFcfa)}</td>
                  <td>
                    {t.provider === 'orange_money'
                      ? 'Orange Money'
                      : t.provider === 'wave'
                        ? 'Wave'
                        : t.provider}
                    {t.providerRef && <p className="text-ink-muted">Réf. {t.providerRef}</p>}
                  </td>
                  <td>{TOPUP[t.status] ?? t.status}</td>
                </tr>
              ))}
            </Table>
          )}
        </div>
      )}
    </Modal>
  );
}
