import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '../lib/api';
import { approvePayout, getPayouts, rejectPayout, type Payout } from '../lib/admin-api';
import { useCan, useMe } from '../lib/auth';
import { dateTime, downloadCsv, fcfa, time } from '../lib/format';
import {
  Badge,
  Button,
  Empty,
  ErrorNote,
  Loading,
  Modal,
  PageHeader,
  Table,
  Tabs,
  useToast,
  type BadgeTone,
} from '../ui';

type Tab = 'a_traiter' | 'approuves' | 'historique';
const STATUS: Record<Payout['status'], { label: string; tone: BadgeTone }> = {
  pending_review: { label: 'En attente', tone: 'amber' },
  second_review: { label: 'Second contrôle', tone: 'lavender' },
  pending: { label: 'Envoyé', tone: 'lavender' },
  done: { label: 'Approuvé', tone: 'green' },
  failed: { label: 'Échec', tone: 'coral' },
  rejected: { label: 'Refusé', tone: 'coral' },
};
const channelLabel = (c: string) =>
  c === 'wave' ? 'Wave' : c === 'orange_money' ? 'Orange Money' : c;

const controlTone = (p: Payout): BadgeTone =>
  p.control === 'Contrôles OK'
    ? 'green'
    : p.control === 'Nouveau bénéficiaire'
      ? 'lavender'
      : 'coral';

/** US-WEB-006 · Demandes de paiement (A07) et revue (A08), double approbation au-delà du seuil. */
export function Payouts() {
  const [tab, setTab] = useState<Tab>('a_traiter');
  const [open, setOpen] = useState<Payout | null>(null);
  const q = useQuery({ queryKey: ['payouts', tab], queryFn: () => getPayouts(tab) });
  const d = q.data;
  const exportCsv = () =>
    d &&
    downloadCsv(`retraits-${tab}.csv`, [
      ['Demande', 'Date', 'Bénéficiaire', 'Canal', 'Montant', 'Contrôle', 'État', 'Approuvé par'],
      ...d.items.map((p) => [
        p.reference,
        p.createdAt,
        p.beneficiary.name,
        `${channelLabel(p.channel)} ${p.destination}`,
        p.amountFcfa,
        p.control,
        STATUS[p.status].label,
        p.approvedBy,
      ]),
    ]);
  return (
    <>
      <PageHeader
        eyebrow="A07 · Trésorerie"
        title="Demandes de paiement"
        subtitle="Validez les retraits après lecture des contrôles de sécurité."
      />
      {q.error ? <ErrorNote error={q.error} /> : null}
      {d && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[1.6fr_1fr]">
          <section className="rounded-card border border-line bg-surface p-6 shadow-card">
            <p className="text-table font-medium">Demandes à valider</p>
            <p className="mt-2 text-[28px] font-medium tabular-nums">
              {fcfa(d.totals.toReviewFcfa)}
            </p>
            <p className="mt-2 text-body">
              {d.totals.toReviewCount} demande{d.totals.toReviewCount > 1 ? 's' : ''} en attente ·{' '}
              {d.totals.attention} exige{d.totals.attention > 1 ? 'nt' : ''} une attention
              particulière
              {d.totals.secondReview ? ` · ${d.totals.secondReview} en second contrôle` : ''}.
            </p>
          </section>
          <section className="flex flex-col gap-2 rounded-card border border-line bg-surface p-6 text-body">
            <p>
              <b>Solde contrôlé</b> avant chaque décaissement
            </p>
            <p>
              <b>Bénéficiaires analysés</b> : nouveau numéro signalé
            </p>
            <p>
              <b>Double approbation</b> au-delà de {fcfa(d.threshold)}
            </p>
            <p className="text-ink-muted">
              SLA moyen · {d.totals.slaMinutes === null ? '—' : `${d.totals.slaMinutes} min`}
            </p>
          </section>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Tabs
          label="Demandes"
          value={tab}
          onChange={setTab}
          items={[
            { value: 'a_traiter', label: 'À traiter', count: d?.totals.toReviewCount },
            { value: 'approuves', label: 'Approuvés' },
            { value: 'historique', label: 'Historique' },
          ]}
        />
        <Button className="ml-auto w-32" disabled={!d?.items.length} onClick={exportCsv}>
          Exporter
        </Button>
      </div>
      {!d ? (
        <Loading />
      ) : d.items.length === 0 ? (
        <Empty
          title={
            tab === 'a_traiter' ? 'Aucune demande à valider.' : 'Aucun retrait dans cette vue.'
          }
        >
          Les demandes de retrait des producteurs arrivent ici.
        </Empty>
      ) : (
        <Table head={['Demande', 'Bénéficiaire', 'Canal', 'Montant', 'Contrôle', 'État', 'Action']}>
          {d.items.map((p) => (
            <tr key={p.id}>
              <td>
                <p className="font-medium">{p.reference}</p>
                <p className="text-ink-muted">{dateTime(p.createdAt)}</p>
              </td>
              <td>{p.beneficiary.name}</td>
              <td>
                <p>{channelLabel(p.channel)}</p>
                <p className="text-ink-muted">{p.destination}</p>
              </td>
              <td className="font-medium tabular-nums">{fcfa(p.amountFcfa)}</td>
              <td>
                <Badge tone={controlTone(p)}>{p.control}</Badge>
              </td>
              <td>
                <Badge tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Badge>
              </td>
              <td>
                {p.status === 'pending_review' || p.status === 'second_review' ? (
                  <Button size="sm" onClick={() => setOpen(p)}>
                    Examiner
                  </Button>
                ) : (
                  <span className="text-ink-muted">{p.approvedBy ?? '—'}</span>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
      {open && <Review p={open} onClose={() => setOpen(null)} />}
    </>
  );
}

const ERR: Record<string, string> = {
  same_approver: 'Le second contrôle doit être fait par un autre membre de l’équipe.',
  own_withdrawal: 'Vous ne pouvez pas approuver un retrait vers votre propre compte.',
  insufficient_balance: 'Le solde du producteur ne couvre plus ce retrait.',
  not_in_review: 'Cette demande a déjà été traitée.',
  forbidden: 'Votre profil n’est pas habilité à approuver les paiements.',
};

/** A08 · Vérification avant action. */
function Review({ p, onClose }: { p: Payout; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const can = useCan();
  const me = useMe();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const fail = (e: unknown) =>
    toast(
      ERR[e instanceof ApiError ? String(e.body?.error) : ''] ??
        'La décision n’a pas été enregistrée.',
      'err',
    );
  const done = async () => {
    await qc.invalidateQueries({ queryKey: ['payouts'] });
    await qc.invalidateQueries({ queryKey: ['inbox'] });
    onClose();
  };
  const approve = useMutation({
    mutationFn: () => approvePayout(p.id),
    onSuccess: async (r) => {
      toast(
        r.status === 'second_review'
          ? 'Première approbation enregistrée : un autre membre de l’équipe doit confirmer.'
          : r.status === 'failed'
            ? 'Le décaissement a échoué : le montant est revenu sur le solde du producteur.'
            : 'Paiement approuvé : le décaissement est lancé.',
      );
      await done();
    },
    onError: fail,
  });
  const reject = useMutation({
    mutationFn: () => rejectPayout(p.id, reason.trim()),
    onSuccess: async () => {
      toast('Demande refusée : le producteur est prévenu.');
      await done();
    },
    onError: fail,
  });
  const mineFirst = p.firstApproval?.id === me.data?.userId;
  const allowed = can('payouts.approve');
  return (
    <Modal
      width="max-w-xl"
      eyebrow="Vérification avant action"
      title="Approuver ce paiement ?"
      onClose={onClose}
      footer={
        rejecting ? (
          <>
            <Button onClick={() => setRejecting(false)}>Retour</Button>
            <Button
              variant="danger"
              disabled={reason.trim().length < 5 || reject.isPending}
              onClick={() => reject.mutate()}
            >
              Confirmer le refus
            </Button>
          </>
        ) : (
          <>
            <Button onClick={onClose}>Annuler</Button>
            {allowed && <Button onClick={() => setRejecting(true)}>Refuser</Button>}
            {allowed && (
              <Button
                variant="primary"
                className="flex-1"
                disabled={approve.isPending || mineFirst || !p.checks.balanceOk}
                onClick={() => approve.mutate()}
              >
                {p.status === 'second_review'
                  ? 'Confirmer (second approbateur)'
                  : p.dualApproval
                    ? 'Approuver (1ʳᵉ approbation)'
                    : 'Approuver le paiement'}
              </Button>
            )}
          </>
        )
      }
    >
      <div className="flex flex-col gap-4 pb-2 text-body">
        <p>
          Cette décision{' '}
          {p.dualApproval && p.status === 'pending_review'
            ? 'enregistre la première approbation ; le décaissement partira après celle d’un second membre de l’équipe'
            : 'déclenchera le décaissement vers le bénéficiaire'}
          . Vérifiez les éléments ci-dessous.
        </p>
        <dl className="grid grid-cols-2 gap-y-2">
          <dt>Référence</dt>
          <dd className="font-medium">{p.reference}</dd>
          <dt>Bénéficiaire</dt>
          <dd className="font-medium">
            {p.beneficiary.name}
            {p.beneficiary.kycStatus === 'approved' ? ' · vérifié' : ''}
          </dd>
          <dt>Canal</dt>
          <dd className="font-medium">
            {channelLabel(p.channel)} · {p.destination}
          </dd>
          <dt>Montant</dt>
          <dd className="font-medium tabular-nums">{fcfa(p.amountFcfa)}</dd>
        </dl>
        <ul className="flex flex-col gap-1">
          <Check
            ok={p.checks.balanceOk}
            label={p.checks.balanceOk ? 'Solde disponible confirmé' : 'Solde insuffisant'}
          />
          <Check
            ok={!p.checks.newBeneficiary}
            label={
              p.checks.newBeneficiary
                ? 'Nouveau bénéficiaire : premier retrait vers ce numéro'
                : 'Bénéficiaire conforme'
            }
          />
          <Check
            ok={p.checks.historyOk}
            label={
              p.checks.historyOk
                ? 'Historique de paiement cohérent'
                : 'Retrait refusé ou échoué auparavant'
            }
          />
          {p.dualApproval && (
            <Check ok={false} warn label="Montant élevé : deux approbateurs distincts exigés" />
          )}
        </ul>
        {p.firstApproval && (
          <p className="rounded-ctl bg-line-soft px-3 py-2 text-ink-muted">
            Première approbation par {p.firstApproval.name}
            {p.firstApproval.at ? ` à ${time(p.firstApproval.at)}` : ''}.
            {mineFirst ? ' Un autre membre de l’équipe doit confirmer.' : ''}
          </p>
        )}
        {!allowed && (
          <p className="rounded-ctl bg-amber px-3 py-2 text-amber-ink">
            Consultation seule : l’approbation est réservée aux administrateurs habilités.
          </p>
        )}
        {rejecting && (
          <label className="flex flex-col gap-1 text-table">
            Motif envoyé au producteur
            <textarea
              autoFocus
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={300}
              className="min-h-20 rounded-ctl border border-line p-2 outline-none focus:border-action"
            />
          </label>
        )}
      </div>
    </Modal>
  );
}
function Check({ ok, label, warn }: { ok: boolean; label: string; warn?: boolean }) {
  return (
    <li className={ok ? 'text-mint-ink' : warn ? 'text-amber-ink' : 'text-coral-ink'}>
      {ok ? '✓' : '!'} {label}
    </li>
  );
}
