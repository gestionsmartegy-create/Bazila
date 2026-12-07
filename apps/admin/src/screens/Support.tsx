import { toE164Senegal } from '@bazila/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '../lib/api';
import {
  closeSessions,
  createTicket,
  decideRecovery,
  getSupport,
  requestRecovery,
  resetAccess,
  ticketAction,
  type TicketDto,
} from '../lib/admin-api';
import { useCan, useMe } from '../lib/auth';
import { UserPanel } from './Users';
import { ago } from '../lib/format';
import {
  Badge,
  Banner,
  Button,
  Card,
  CardTitle,
  Empty,
  ErrorNote,
  Loading,
  Modal,
  PageHeader,
  Table,
  useToast,
  type BadgeTone,
} from '../ui';

const PRIORITY: Record<TicketDto['priority'], { label: string; tone: BadgeTone }> = {
  haute: { label: 'Haute', tone: 'coral' },
  moyenne: { label: 'Moyenne', tone: 'amber' },
  normale: { label: 'Normale', tone: 'grey' },
};
const CONTROL: Record<TicketDto['control'], string> = {
  identite: 'Identité à confirmer',
  double_verification: 'Double vérification requise',
  info: 'Information',
};

/** US-WEB-009 · Centre de support (A12). */
export function Support() {
  const qc = useQueryClient();
  const toast = useToast();
  const can = useCan();
  const me = useMe();
  const q = useQuery({ queryKey: ['support'], queryFn: getSupport });
  const [creating, setCreating] = useState(false);
  const [ticket, setTicket] = useState<TicketDto | null>(null);
  // Fiche de la personne ; en venant d'un ticket, la fermer ramène au ticket
  const [person, setPerson] = useState<{ id: string; from?: TicketDto } | null>(null);
  const d = q.data;
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['support'] }),
      qc.invalidateQueries({ queryKey: ['inbox'] }),
    ]);
  const decide = useMutation({
    mutationFn: (v: { id: string; decision: 'approve' | 'reject' }) =>
      decideRecovery(v.id, v.decision),
    onSuccess: async (r) => {
      toast(
        r.status === 'approuvee'
          ? 'Numéro changé : appareils déconnectés, SMS envoyés aux deux numéros.'
          : 'Récupération refusée.',
      );
      await refresh();
    },
    onError: (e) =>
      toast(
        e instanceof ApiError && e.body?.error === 'same_approver'
          ? 'Un autre membre de l’équipe doit confirmer.'
          : 'La décision n’a pas été enregistrée.',
        'err',
      ),
  });
  return (
    <>
      <PageHeader
        eyebrow="A12 · Assistance utilisateurs"
        title="Centre de support"
        subtitle="Résolvez les demandes sans accéder aux secrets ni contourner les contrôles."
      />
      <Banner
        tone="night"
        title="Tickets et accès des utilisateurs"
        action={
          <Button variant="light" className="w-44" onClick={() => setCreating(true)}>
            Créer un ticket
          </Button>
        }
      >
        Le support voit le contexte utile, agit uniquement avec consentement et laisse une trace de
        chaque intervention.
      </Banner>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-3">
        <Banner tone="mint" title="Ce que le support ne voit jamais">
          Le PIN, le code SMS et les codes de récupération
        </Banner>
        <Banner tone="lavender" title="Réinitialiser un accès">
          Une preuve d’identité est exigée, chaque geste est inscrit au journal
        </Banner>
        <Banner tone="amber" title="Changer de téléphone">
          Préparé par un membre du support, confirmé par un autre
        </Banner>
      </div>
      {q.error ? <ErrorNote error={q.error} /> : null}
      <Card>
        <CardTitle>File prioritaire · Demandes à traiter</CardTitle>
        <div className="p-5">
          {!d ? (
            <Loading />
          ) : d.tickets.length === 0 ? (
            <Empty title="Aucune demande en cours" />
          ) : (
            <Table head={['Ticket', 'Utilisateur', 'Demande', 'Contrôle', 'Priorité', '']}>
              {d.tickets.map((t) => (
                <tr key={t.id}>
                  <td>
                    <p className="font-medium">{t.reference}</p>
                    <p className="text-ink-muted">{ago(t.createdAt)}</p>
                  </td>
                  <td>
                    {t.user ? (
                      <PersonLink name={t.user.name} onOpen={() => setPerson({ id: t.user!.id })} />
                    ) : (
                      (t.contactPhone ?? '—')
                    )}
                  </td>
                  <td className="max-w-[260px]">{t.request}</td>
                  <td>{CONTROL[t.control]}</td>
                  <td>
                    <Badge tone={PRIORITY[t.priority].tone}>{PRIORITY[t.priority].label}</Badge>
                  </td>
                  <td>
                    <Button size="sm" onClick={() => setTicket(t)}>
                      Traiter
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </div>
      </Card>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle>Qualité de service</CardTitle>
          <div className="p-5">
            <p className="text-[24px] font-medium">
              {d?.quality.avgFirstResponseMinutes === null || !d
                ? '—'
                : `${d.quality.avgFirstResponseMinutes} min`}
            </p>
            <p className="text-table">Temps de première réponse (7 jours)</p>
            <p className="mt-3 text-body">
              {d?.quality.within30Pct === null || !d
                ? 'Pas encore de mesure.'
                : `${d.quality.within30Pct} % des demandes reçoivent une première réponse en moins de 30 minutes.`}
            </p>
          </div>
        </Card>
        <Card>
          <CardTitle>Récupérations à confirmer</CardTitle>
          <ul className="flex flex-col gap-3 p-5 text-body">
            {d?.recoveries.length === 0 && (
              <li className="text-ink-muted">Aucune récupération en attente.</li>
            )}
            {d?.recoveries.map((r) => (
              <li key={r.id} className="rounded-card border border-line p-3">
                <p className="font-medium">
                  <PersonLink name={r.user.name} onOpen={() => setPerson({ id: r.user.id })} /> →{' '}
                  {r.newPhone}
                </p>
                <p className="text-table">
                  {r.reason} · préparé par {r.requestedBy}, {ago(r.createdAt)}
                </p>
                {can('users.manage') && r.requestedById !== me.data?.userId && (
                  <div className="mt-2 flex gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => decide.mutate({ id: r.id, decision: 'approve' })}
                    >
                      Confirmer le changement
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => decide.mutate({ id: r.id, decision: 'reject' })}
                    >
                      Refuser
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>
      {creating && <CreateTicket onClose={() => setCreating(false)} onDone={refresh} />}
      {ticket && (
        <TicketPanel
          t={ticket}
          onClose={() => setTicket(null)}
          onDone={refresh}
          onPerson={(id) => {
            setPerson({ id, from: ticket });
            setTicket(null);
          }}
        />
      )}
      {person && (
        <UserPanel
          id={person.id}
          onClose={() => {
            if (person.from) setTicket(person.from);
            setPerson(null);
          }}
        />
      )}
    </>
  );
}

/** Formulaire minimal (S02 : l'écran de ticket n'est pas conçu ; à valider en revue). */
function CreateTicket({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: () => Promise<unknown>;
}) {
  const toast = useToast();
  const [f, setF] = useState({ phone: '', request: '', control: 'info', priority: 'normale' });
  const m = useMutation({
    mutationFn: () => createTicket({ ...f, phone: toE164Senegal(f.phone) }),
    onSuccess: async (t) => {
      toast(`${t.reference} créé`);
      await onDone();
      onClose();
    },
    onError: () => toast('Le ticket n’a pas été créé : vérifiez le numéro.', 'err'),
  });
  return (
    <Modal
      width="max-w-lg"
      eyebrow="Nouvelle demande"
      title="Créer un ticket"
      onClose={onClose}
      footer={
        <Button
          variant="primary"
          disabled={
            f.request.trim().length < 5 || f.phone.replace(/\D/g, '').length < 9 || m.isPending
          }
          onClick={() => m.mutate()}
        >
          Créer le ticket
        </Button>
      }
    >
      <div className="flex flex-col gap-3 pb-2 text-table">
        <label className="flex flex-col gap-1">
          Téléphone de l’utilisateur
          <input
            value={f.phone}
            onChange={(e) => setF({ ...f, phone: e.target.value })}
            placeholder="77 123 45 67"
            className="h-10 rounded-ctl border border-line px-3 text-body outline-none focus:border-action"
          />
        </label>
        <label className="flex flex-col gap-1">
          Demande
          <textarea
            value={f.request}
            onChange={(e) => setF({ ...f, request: e.target.value })}
            maxLength={300}
            className="min-h-20 rounded-ctl border border-line p-2 text-body outline-none focus:border-action"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            Contrôle
            <select
              value={f.control}
              onChange={(e) => setF({ ...f, control: e.target.value })}
              className="h-10 rounded-ctl border border-line px-2"
            >
              {Object.entries(CONTROL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            Priorité
            <select
              value={f.priority}
              onChange={(e) => setF({ ...f, priority: e.target.value })}
              className="h-10 rounded-ctl border border-line px-2"
            >
              {Object.entries(PRIORITY).map(([v, l]) => (
                <option key={v} value={v}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
    </Modal>
  );
}

/** Actions de compte sur un ticket : toutes journalisées, aucune ne lit ni ne définit de secret. */
function TicketPanel({
  t,
  onClose,
  onDone,
  onPerson,
}: {
  t: TicketDto;
  onClose: () => void;
  onDone: () => Promise<unknown>;
  onPerson: (userId: string) => void;
}) {
  const toast = useToast();
  const can = useCan();
  const [identity, setIdentity] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [phone, setPhone] = useState('');
  const [reason, setReason] = useState('');
  const run = useMutation({
    mutationFn: async (fn: () => Promise<unknown>) => fn(),
    onSuccess: async () => onDone(),
    onError: (e) =>
      toast(
        e instanceof ApiError && e.body?.error === 'phone_in_use'
          ? 'Ce numéro est déjà rattaché à un autre compte.'
          : 'L’action a échoué.',
        'err',
      ),
  });
  const act = (fn: () => Promise<unknown>, ok: string) =>
    run.mutate(fn, { onSuccess: () => toast(ok) });
  const uid = t.user?.id;
  return (
    <Modal
      width="max-w-2xl"
      eyebrow={t.reference}
      title={t.request}
      onClose={onClose}
      footer={
        <>
          {t.status === 'ouvert' && (
            <Button onClick={() => act(() => ticketAction(t.id, 'take'), 'Ticket pris en charge')}>
              Prendre en charge
            </Button>
          )}
          <Button
            variant="primary"
            onClick={() =>
              act(async () => {
                await ticketAction(t.id, 'resolve');
                onClose();
              }, 'Ticket résolu')
            }
          >
            Marquer résolu
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 pb-2 text-body">
        <p>
          {t.user ? (
            <>
              <PersonLink name={t.user.name} onOpen={() => onPerson(t.user!.id)} /> · {t.user.phone}
            </>
          ) : (
            `Contact : ${t.contactPhone ?? '—'} (aucun compte BAZILA)`
          )}{' '}
          · {CONTROL[t.control]}
        </p>
        {uid && can('support.account_actions') && (
          <>
            <label className="flex items-center gap-2 rounded-ctl bg-amber px-3 py-2 text-amber-ink">
              <input
                type="checkbox"
                checked={identity}
                onChange={(e) => setIdentity(e.target.checked)}
              />
              J’ai vérifié l’identité de la personne (questions sur le compte, pièce présentée au
              kiosque).
            </label>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-3">
              <Action
                title="Réinitialiser l’accès"
                text="Débloque le compte et envoie par SMS la marche « Code PIN oublié ». Aucun PIN n’est défini par le support."
                badge="Preuve d’identité requise"
                disabled={!identity}
                onClick={() => act(() => resetAccess(uid, t.id), 'Accès réinitialisé : SMS envoyé')}
              />
              <Action
                title="Récupérer un compte"
                text="Changement de téléphone ou perte d’appareil : préparé ici, confirmé par un autre membre."
                badge="Double contrôle requis"
                disabled={!identity}
                onClick={() => setRecovery(true)}
              />
              <Action
                title="Clore les sessions"
                text="Révoque les appareils connus et force une nouvelle connexion."
                badge="Action journalisée"
                onClick={() => act(() => closeSessions(uid, t.id), 'Sessions closes')}
              />
            </div>
            <p className="text-table text-ink-muted">
              La session assistée n’est pas encore disponible (non conçue).
            </p>
          </>
        )}
        {recovery && uid && (
          <section className="rounded-card border border-line p-4">
            <h3 className="text-h2">Préparer la récupération</h3>
            <label className="mt-2 flex flex-col gap-1 text-table">
              Nouveau numéro
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="77 123 45 67"
                className="h-10 rounded-ctl border border-line px-3 text-body outline-none focus:border-action"
              />
            </label>
            <label className="mt-2 flex flex-col gap-1 text-table">
              Motif et preuve
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Téléphone perdu, identité vérifiée au kiosque"
                className="h-10 rounded-ctl border border-line px-3 text-body outline-none focus:border-action"
              />
            </label>
            <Button
              className="mt-3"
              variant="primary"
              disabled={reason.trim().length < 5 || phone.replace(/\D/g, '').length < 9}
              onClick={() =>
                act(async () => {
                  await requestRecovery({
                    userId: uid,
                    newPhone: toE164Senegal(phone),
                    reason: reason.trim(),
                    ticketId: t.id,
                  });
                  setRecovery(false);
                }, 'Récupération préparée : un autre membre doit la confirmer.')
              }
            >
              Envoyer pour confirmation
            </Button>
          </section>
        )}
      </div>
    </Modal>
  );
}
function Action({
  title,
  text,
  badge,
  onClick,
  disabled,
}: {
  title: string;
  text: string;
  badge: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex flex-col items-start gap-2 rounded-card border border-line p-3 text-left transition-colors hover:border-ink-faint disabled:opacity-50"
    >
      <span className="font-medium">{title}</span>
      <span className="text-table">{text}</span>
      <Badge tone="lavender">{badge}</Badge>
    </button>
  );
}

/** Nom cliquable : ouvre la fiche de la personne (le Super Admin y voit la fiche confidentielle). */
function PersonLink({ name, onOpen }: { name: string; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="text-left font-medium underline decoration-line underline-offset-4 transition-colors hover:decoration-ink"
    >
      {name}
    </button>
  );
}
