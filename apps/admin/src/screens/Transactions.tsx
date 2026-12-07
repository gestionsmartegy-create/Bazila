import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  downloadReceipt,
  getTransaction,
  getTransactions,
  sendReceipt,
  sendTxToControl,
  type Tx,
  type TxFlux,
} from '../lib/admin-api';
import { ApiError } from '../lib/api';
import { downloadCsv, fcfa, millions, time } from '../lib/format';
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

type State = 'tous' | 'a_verifier' | 'reussie' | 'echec';
const FLUX: Record<TxFlux, { label: string; tone: BadgeTone }> = {
  encaissement: { label: 'Encaissement', tone: 'green' },
  commission: { label: 'Commission', tone: 'lavender' },
  remboursement: { label: 'Remboursement', tone: 'amber' },
  exception: { label: 'Exception', tone: 'coral' },
};
const STATE: Record<Tx['state'], { label: string; tone: BadgeTone }> = {
  reussie: { label: 'Réussie', tone: 'green' },
  a_verifier: { label: 'À vérifier', tone: 'amber' },
  echec: { label: 'Échec', tone: 'coral' },
  remboursee: { label: 'Remboursée', tone: 'grey' },
};

/** US-WEB-005 · Transactions (A05) et journal (A06). */
export function Transactions() {
  const [state, setState] = useState<State>('tous');
  const [flux, setFlux] = useState<TxFlux | ''>('');
  const [period, setPeriod] = useState('30j');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const r = useQuery({
    queryKey: ['transactions', state, flux, period, q],
    queryFn: () =>
      getTransactions({ state, period, ...(flux ? { flux } : {}), ...(q ? { q } : {}) }),
  });
  const d = r.data;
  return (
    <>
      <PageHeader
        eyebrow="A05 · Opérations"
        title="Transactions"
        subtitle="Suivez les encaissements, commissions et exceptions de paiement."
        actions={
          <Button
            disabled={!d?.items.length}
            onClick={() =>
              d &&
              downloadCsv(`journal-${period}.csv`, [
                ['Référence', 'Flux', 'De', 'Vers', 'Montant', 'Canal', 'État', 'Date'],
                ...d.items.map((t) => [
                  t.reference,
                  FLUX[t.flux].label,
                  t.from,
                  t.to,
                  t.amountFcfa,
                  t.channel,
                  STATE[t.state].label,
                  t.at,
                ]),
              ])
            }
          >
            Télécharger le journal
          </Button>
        }
      />
      {r.error ? <ErrorNote error={r.error} /> : null}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Kpi
          tone="green"
          value={d ? millions(d.kpis.collectedTodayFcfa) : '—'}
          label="Encaissements aujourd’hui"
          hint="FCFA"
        />
        <Kpi
          tone="lavender"
          value={d ? millions(d.kpis.commissionTodayFcfa) : '—'}
          label="Commissions estimées"
          hint="FCFA · aujourd’hui"
        />
        <Kpi
          tone="amber"
          value={
            d?.kpis.successRatePct === null || !d
              ? '—'
              : `${d.kpis.successRatePct.toLocaleString('fr-FR')} %`
          }
          label="Taux de succès"
          hint="Sur la période affichée"
        />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {(['', 'encaissement', 'commission', 'remboursement', 'exception'] as const).map((f) => {
          const s = d?.byFlux[f || 'tous'];
          return (
            <button
              key={f || 'tous'}
              type="button"
              onClick={() => setFlux(f)}
              aria-pressed={flux === f}
              className={`rounded-card border p-4 text-left ${flux === f ? 'border-action bg-line-soft' : 'border-line bg-surface hover:border-action'}`}
            >
              <p className="text-table font-medium">
                {f ? FLUX[f].label : 'Tous les flux'} · {s?.count ?? '—'}
              </p>
              <p className="mt-1 text-table text-ink-muted tabular-nums">
                {s ? fcfa(s.amountFcfa) : ''}
              </p>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Tabs
          label="État"
          value={state}
          onChange={setState}
          items={[
            { value: 'tous', label: 'Tous' },
            { value: 'a_verifier', label: 'À vérifier' },
            { value: 'reussie', label: 'Réussie' },
            { value: 'echec', label: 'Échec' },
          ]}
        />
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
        label="Rechercher une transaction"
        placeholder="N° de commande, montant ou bénéficiaire"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {!d ? (
        <Loading />
      ) : d.items.length === 0 ? (
        <Empty title="Aucune transaction pour ces filtres">
          Élargissez la période ou retirez un filtre.
        </Empty>
      ) : (
        <Table head={['Référence', 'Flux', 'Parties', 'Montant', 'Canal', 'État', 'Heure']}>
          {d.items.map((t) => (
            <tr
              key={t.id}
              tabIndex={0}
              className="cursor-pointer hover:bg-page"
              onClick={() => setOpen(t.id)}
              onKeyDown={(e) => e.key === 'Enter' && setOpen(t.id)}
            >
              <td>
                <p className="font-medium">{t.reference}</p>
                {t.orderRef && (
                  <p className="text-ink-muted">CMD-{t.orderRef.replace(/^BZ-/, '')}</p>
                )}
              </td>
              <td>
                <Badge tone={FLUX[t.flux].tone}>{FLUX[t.flux].label}</Badge>
                <p className="mt-1 text-ink-muted">{t.label}</p>
              </td>
              <td>
                <p>{t.from}</p>
                <p className="text-ink-muted">{t.to}</p>
              </td>
              <td className="font-medium tabular-nums">{fcfa(t.amountFcfa)}</td>
              <td>{t.channel}</td>
              <td>
                <Badge tone={STATE[t.state].tone}>{STATE[t.state].label}</Badge>
                {t.sentToControl && (
                  <p className="mt-1 text-[12px] text-lavender-ink">Au contrôle</p>
                )}
              </td>
              <td className="tabular-nums">{time(t.at)}</td>
            </tr>
          ))}
        </Table>
      )}
      {d && (
        <p className="text-table">
          {d.total} flux affiché{d.total > 1 ? 's' : ''} · cliquez une ligne pour voir le journal
          détaillé
        </p>
      )}
      {open && <TxModal id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function TxModal({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['tx', id], queryFn: () => getTransaction(id) });
  const send = useMutation({
    mutationFn: () => sendTxToControl(id),
    onSuccess: async () => {
      toast('Transaction envoyée au contrôle');
      await qc.invalidateQueries({ queryKey: ['transactions'] });
      await qc.invalidateQueries({ queryKey: ['tx', id] });
    },
    onError: () => toast('L’envoi au contrôle a échoué.', 'err'),
  });
  const [mailing, setMailing] = useState(false);
  const [email, setEmail] = useState(() => localStorage.getItem('bz.controlEmail') ?? '');
  const [note, setNote] = useState('');
  const receipt = useMutation({
    mutationFn: (orderId: string) => downloadReceipt(orderId),
    onError: () => toast('Le reçu n’a pas pu être téléchargé.', 'err'),
  });
  const mail = useMutation({
    mutationFn: (orderId: string) =>
      sendReceipt(orderId, {
        ...(email.trim() ? { email: email.trim() } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: (r) => {
      if (email.trim()) localStorage.setItem('bz.controlEmail', email.trim());
      setMailing(false);
      setNote('');
      toast(`Reçu envoyé à ${r.to}`);
    },
    onError: (e) =>
      toast(
        e instanceof ApiError && e.body?.error === 'email_required'
          ? 'Indiquez l’adresse de l’équipe de contrôle.'
          : 'L’envoi du reçu a échoué.',
        'err',
      ),
  });
  const t = q.data;
  return (
    <Modal
      eyebrow="Journal de transaction"
      title={t?.reference ?? 'Transaction'}
      onClose={onClose}
      footer={
        t && (
          <>
            {t.orderId && !mailing && (
              <>
                <Button disabled={receipt.isPending} onClick={() => receipt.mutate(t.orderId!)}>
                  Télécharger le reçu
                </Button>
                <Button onClick={() => setMailing(true)}>Envoyer le reçu</Button>
              </>
            )}
            {t.orderId && mailing && (
              <>
                <Button onClick={() => setMailing(false)}>Annuler</Button>
                <Button
                  variant="primary"
                  disabled={mail.isPending}
                  onClick={() => mail.mutate(t.orderId!)}
                >
                  Envoyer le PDF
                </Button>
              </>
            )}
            {mailing ? null : t.state === 'a_verifier' && !t.sentToControl ? (
              <Button
                variant="primary"
                className="min-w-56"
                disabled={send.isPending}
                onClick={() => send.mutate()}
              >
                Envoyer au contrôle
              </Button>
            ) : (
              <Button variant="primary" className="min-w-40" onClick={onClose}>
                Fermer
              </Button>
            )}
          </>
        )
      }
    >
      {q.error ? (
        <ErrorNote error={q.error} />
      ) : !t ? (
        <Loading />
      ) : (
        <div className="flex flex-col gap-4 pb-2 text-body">
          <p>
            {t.label} · {t.orderRef ? `CMD-${t.orderRef.replace(/^BZ-/, '')}` : ''} ·{' '}
            {STATE[t.state].label}
          </p>
          <div className="grid grid-cols-3 rounded-card border border-line text-table">
            {[
              ['Montant du flux', fcfa(t.amountFcfa)],
              ['Type', FLUX[t.flux].label],
              ['Canal', t.channel],
            ].map(([k, v]) => (
              <div key={k} className="p-3">
                <p className="text-ink-muted">{k}</p>
                <p className="font-medium">{v}</p>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
            <section className="rounded-card border border-line p-4">
              <h3 className="text-h2">Qui est impliqué ?</h3>
              <p className="mt-2">
                {t.from}
                <br />
                <span className="text-ink-muted">Initiateur ou payeur</span>
              </p>
              <p className="mt-2">
                {t.to}
                <br />
                <span className="text-ink-muted">Bénéficiaire</span>
              </p>
            </section>
            <section className="rounded-card border border-line p-4">
              <h3 className="text-h2">Preuve et risque</h3>
              <ul className="mt-2 flex flex-col gap-1">
                <li>{t.proofs.uniqueReference ? '✓' : '!'} Référence unique et anti-doublon</li>
                <li>{t.proofs.amountMatches ? '✓' : '!'} Montant conforme à la commande</li>
                <li>
                  {t.proofs.providerRef
                    ? `✓ Référence opérateur ${t.proofs.providerRef}`
                    : '— Pas de référence opérateur'}
                </li>
              </ul>
            </section>
          </div>
          {mailing && (
            <section className="rounded-card bg-page p-4">
              <h3 className="text-h2">Envoyer le reçu PDF</h3>
              <label className="mt-2 flex flex-col gap-2 text-table">
                Adresse de l’équipe de contrôle
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Laisser vide pour l’adresse configurée"
                  className="h-9 rounded-ctl border border-line bg-surface px-2 outline-none focus:border-action"
                />
              </label>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={300}
                placeholder="Note jointe (facultatif)"
                className="mt-2 min-h-16 w-full rounded-ctl border border-line bg-surface p-2 text-table outline-none focus:border-action"
              />
              <p className="mt-1 text-[12px] text-ink-muted">
                L’envoi est enregistré dans le journal d’audit.
              </p>
            </section>
          )}
          {t.cash && (
            <section className="rounded-card border border-line p-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-h2">Paiement en espèces</h3>
                <Badge tone={t.cash.settled ? 'green' : 'amber'}>
                  {t.cash.settled ? 'Confirmé des deux côtés' : 'Confirmation en attente'}
                </Badge>
              </div>
              <ul className="mt-2 flex flex-col gap-1 text-table">
                <li>
                  Acheteur, marchandise reçue et payée :{' '}
                  {t.cash.buyerConfirmedAt ? (
                    time(t.cash.buyerConfirmedAt)
                  ) : (
                    <span className="text-ink-muted">pas encore confirmé</span>
                  )}
                </li>
                {t.cash.producers.map((p) => (
                  <li key={p.id}>
                    {p.name}, espèces reçues :{' '}
                    {p.confirmedAt ? (
                      time(p.confirmedAt)
                    ) : (
                      <span className="text-ink-muted">pas encore confirmé</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="rounded-card border border-line p-4">
            <h3 className="text-h2">Événements enregistrés</h3>
            <ul className="mt-2 flex flex-col gap-1 text-table">
              {t.events.length === 0 && <li className="text-ink-muted">Aucun événement.</li>}
              {t.events.map((e, i) => (
                <li key={i}>
                  {time(e.at)} · {e.label}
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </Modal>
  );
}
