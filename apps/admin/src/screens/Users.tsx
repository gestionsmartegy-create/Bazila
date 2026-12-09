import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import {
  decideFranchise,
  getUser,
  getUsersPage,
  logoutAll,
  reactivateUser,
  requestUserDeletion,
  setRole,
  suspendUser,
  type UserConfidential,
  type UserDetail,
} from '../lib/admin-api';
import { useCan } from '../lib/auth';
import { ago, dateTime, fcfa, num, pct } from '../lib/format';
import {
  Avatar,
  Badge,
  Button,
  Empty,
  ErrorNote,
  Kpi,
  Loading,
  Modal,
  PageHeader,
  SearchField,
  Select,
  Table,
  useToast,
  type BadgeTone,
} from '../ui';
import { ACTION_LABEL, DOC_LABEL, PROFILE_LABEL, USER_STATE } from './labels';

/** US-WEB-003 · Utilisateurs (A02). */
export function Users() {
  const search = useSearch({ from: '/shell/utilisateurs' });
  const navigate = useNavigate({ from: '/utilisateurs' });
  const toast = useToast();
  const [q, setQ] = useState('');
  const [state, setState] = useState('');
  const [page, setPage] = useState(1);
  const role = search.role ?? '';
  const list = useQuery({
    queryKey: ['users', q, role, state, page],
    queryFn: () => getUsersPage({ q, role, state, page, pageSize: 20 }),
    placeholderData: keepPreviousData,
  });
  const d = list.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / d.pageSize)) : 1;

  return (
    <>
      <PageHeader
        eyebrow="A02 · Pilotage"
        title="Utilisateurs"
        subtitle="Gérez les accès, rôles et états de compte de la plateforme."
      />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Kpi
          tone="green"
          value={d ? num(d.counts.active) : '—'}
          label="Utilisateurs actifs"
          hint={d ? `${pct(d.counts.activeChangePct)} vs mois dernier` : ''}
        />
        <Kpi
          tone="lavender"
          value={d ? num(d.counts.newWeek) : '—'}
          label="Nouveaux cette semaine"
          hint={d ? `+${d.counts.newToday} inscrits aujourd’hui` : ''}
        />
        <Kpi
          tone="amber"
          value={d ? num(d.counts.toReview) : '—'}
          label="Profils à contrôler"
          hint="Objectif : traités sous 24 h"
          onClick={() => void navigate({ to: '/kyc' })}
        />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <SearchField
          label="Rechercher un utilisateur"
          placeholder="Nom, téléphone ou identifiant"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
        <Select
          label="Rôle"
          value={role}
          onChange={(v) => {
            void navigate({ search: (s) => ({ ...s, role: v || undefined }) });
            setPage(1);
          }}
          options={[
            { value: '', label: 'Tous les rôles' },
            { value: 'producteur', label: 'Producteurs' },
            { value: 'acheteur', label: 'Acheteurs' },
            { value: 'franchise', label: 'Franchisés' },
            { value: 'agent', label: 'Agents terrain' },
            { value: 'staff', label: 'Équipe BAZILA' },
          ]}
        />
        <Select
          label="État"
          value={state}
          onChange={(v) => {
            setState(v);
            setPage(1);
          }}
          options={[
            { value: '', label: 'Tous les états' },
            { value: 'actif', label: 'Actif' },
            { value: 'a_verifier', label: 'À vérifier' },
            { value: 'suspendu', label: 'Suspendu' },
          ]}
        />
        {/* S01 : la création d'utilisateur n'est pas conçue dans les maquettes */}
        <Button
          variant="primary"
          className="w-32"
          onClick={() => toast('Création d’utilisateur disponible dans le produit final')}
        >
          Ajouter
        </Button>
      </div>

      {list.error ? <ErrorNote error={list.error} /> : null}
      {!d ? (
        <Loading />
      ) : d.items.length === 0 ? (
        <Empty title="Aucun utilisateur ne correspond">Modifiez la recherche ou les filtres.</Empty>
      ) : (
        <Table head={['Utilisateur', 'Rôle', 'Zone', 'État', 'Dernière activité']}>
          {d.items.map((u) => (
            <tr
              key={u.id}
              tabIndex={0}
              className="cursor-pointer hover:bg-page"
              onClick={() => void navigate({ search: (s) => ({ ...s, id: u.id }) })}
              onKeyDown={(e) =>
                e.key === 'Enter' && void navigate({ search: (s) => ({ ...s, id: u.id }) })
              }
            >
              <td>
                <div className="flex items-center gap-3">
                  <Avatar name={u.name} />
                  <div>
                    <p className="font-medium">{u.name}</p>
                    <p className="text-ink-muted">UID · {u.uid}</p>
                  </div>
                </div>
              </td>
              <td>
                {[u.staffRole, ...u.roles]
                  .filter(Boolean)
                  .map((r) => PROFILE_LABEL[r!] ?? r)
                  .join(', ') || '—'}
              </td>
              <td>{u.zone ?? '—'}</td>
              <td>
                <Badge tone={USER_STATE[u.state].tone}>{USER_STATE[u.state].label}</Badge>
              </td>
              <td>{ago(u.lastActivityAt)}</td>
            </tr>
          ))}
        </Table>
      )}
      {d && d.total > d.pageSize && (
        <nav className="flex items-center gap-3 text-table" aria-label="Pagination">
          <span>
            {num(d.total)} utilisateurs · page {page} sur {pages}
          </span>
          <Button size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Précédente
          </Button>
          <Button size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Suivante
          </Button>
        </nav>
      )}
      {search.id && (
        <UserPanel
          id={search.id}
          onClose={() => void navigate({ search: (s) => ({ ...s, id: undefined }) })}
        />
      )}
    </>
  );
}

/** Fiche utilisateur : actions existantes de US-ADM-005, toutes journalisées côté serveur. */
export function UserPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const can = useCan();
  const q = useQuery({ queryKey: ['user', id], queryFn: () => getUser(id) });
  const act = useMutation({
    mutationFn: async (fn: () => Promise<unknown>) => fn(),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['user', id] });
      await qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (e) =>
      toast(
        e instanceof Error && e.message === 'self'
          ? 'Action impossible sur votre propre compte.'
          : 'L’action a échoué.',
        'err',
      ),
  });
  const d = q.data;
  const u = d?.user;
  const run = (fn: () => Promise<unknown>, ok: string) =>
    act.mutate(fn, { onSuccess: () => toast(ok) });
  return (
    <Modal
      title={u?.name ?? 'Utilisateur'}
      eyebrow="Fiche utilisateur"
      onClose={onClose}
      footer={
        u && can('users.manage') ? (
          <>
            {u.isSuspended ? (
              <Button
                variant="primary"
                onClick={() => run(() => reactivateUser(id), 'Compte réactivé')}
              >
                Réactiver le compte
              </Button>
            ) : (
              <Button
                variant="danger"
                onClick={() => run(() => suspendUser(id), 'Compte suspendu, appareils déconnectés')}
              >
                Suspendre
              </Button>
            )}
            <Button onClick={() => run(() => logoutAll(id), 'Tous les appareils sont déconnectés')}>
              Déconnecter tous les appareils
            </Button>
            <Button
              onClick={() =>
                run(
                  () => setRole(id, 'agent', u.roles.includes('agent') ? 'remove' : 'add'),
                  'Rôle mis à jour',
                )
              }
            >
              {u.roles.includes('agent') ? 'Retirer le rôle agent' : 'Attribuer le rôle agent'}
            </Button>
            {!d?.confidential?.deletionRequestedAt && (
              <Button
                variant="danger"
                onClick={() => {
                  const ticket = window.prompt(
                    'Suppression du compte demandée hors de l’application.\n' +
                      'Identité vérifiée par téléphone ? Indiquez le ticket (ex. SUP-9042) pour confirmer.',
                  );
                  if (ticket === null) return;
                  run(
                    () => requestUserDeletion(id, ticket.trim() || undefined),
                    'Suppression programmée : effacement dans 30 jours',
                  );
                }}
              >
                Programmer la suppression
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      {q.error ? (
        <ErrorNote error={q.error} />
      ) : !d || !u ? (
        <Loading />
      ) : (
        <div className="flex flex-col gap-5 pb-2 text-body">
          <div className="grid gap-3 rounded-card border border-line p-4 sm:grid-cols-3">
            <Field k="Téléphone" v={u.phone} />
            <Field k="Rôles" v={u.roles.map((r) => PROFILE_LABEL[r] ?? r).join(', ')} />
            <Field k="Zone" v={[u.commune, u.region].filter(Boolean).join(', ') || '—'} />
            <Field
              k="KYC"
              v={
                u.kycStatus === 'approved'
                  ? 'Vérifié'
                  : u.kycStatus === 'pending'
                    ? 'À vérifier'
                    : u.kycStatus === 'rejected'
                      ? 'Refusé / à compléter'
                      : 'Non soumis'
              }
            />
            <Field k="Membre depuis" v={dateTime(u.memberSince)} />
            <Field k="Label BAZILA" v={u.isCertified ? 'Certifié' : 'Non'} />
          </div>
          {d.franchiseRequest?.status === 'pending' && can('users.manage') && (
            <div className="rounded-card border border-line p-4">
              <p className="font-medium">Demande « Devenir franchisé » en attente</p>
              {d.franchiseRequest.message && <p className="mt-1">{d.franchiseRequest.message}</p>}
              <div className="mt-3 flex gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() =>
                    run(
                      () => decideFranchise(d.franchiseRequest!.id, 'approve'),
                      'Demande approuvée',
                    )
                  }
                >
                  Approuver
                </Button>
                <Button
                  size="sm"
                  onClick={() =>
                    run(() => decideFranchise(d.franchiseRequest!.id, 'reject'), 'Demande refusée')
                  }
                >
                  Refuser
                </Button>
              </div>
            </div>
          )}
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
            <div>
              <h3 className="text-[13px] font-medium text-ink">Appareils connus</h3>
              <ul className="mt-2 flex flex-col gap-1 text-table">
                {d.devices.length === 0 && (
                  <li className="text-ink-muted">Aucun appareil mémorisé.</li>
                )}
                {d.devices.map((x) => (
                  <li key={x.id}>
                    {x.deviceName} · {ago(x.lastUsedAt)}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-[13px] font-medium text-ink">Activité</h3>
              <p className="mt-2 text-table">
                {d.activeProductsCount} produit{d.activeProductsCount > 1 ? 's' : ''} en vente sur{' '}
                {d.productsCount} · {d.offersCount} offres · {d.kycDocCount} pièces KYC
              </p>
              {d.purchases.orders > 0 && (
                <p className="mt-1 text-table">
                  Achats : {d.purchases.orders} commande{d.purchases.orders > 1 ? 's' : ''} livrée
                  {d.purchases.orders > 1 ? 's' : ''} · {fcfa(d.purchases.totalFcfa)}
                </p>
              )}
            </div>
          </div>
          {d.sales && (
            <div className="grid gap-3 rounded-card border border-line p-4 sm:grid-cols-4">
              <Field k="Commandes vendues" v={String(d.sales.orders)} />
              <Field k="Kg vendus" v={`${d.sales.kg.toLocaleString('fr-FR')} kg`} />
              <Field k="Ventes brutes" v={fcfa(d.sales.grossFcfa)} />
              <Field k="Commission BAZILA" v={fcfa(d.sales.commissionFcfa)} />
              <Field k="Net producteur" v={fcfa(d.sales.netFcfa)} />
              <Field k="Solde disponible" v={fcfa(d.sales.balanceFcfa)} />
              <Field k="Remboursé (litiges)" v={fcfa(d.sales.refundedFcfa)} />
              <Field k="Dernière vente" v={d.sales.lastSaleAt ? ago(d.sales.lastSaleAt) : '—'} />
            </div>
          )}
          {d.products.length > 0 && (
            <div>
              <h3 className="text-[13px] font-medium text-ink">Ce qu’il vend</h3>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-table">
                  <thead className="text-left text-ink-muted">
                    <tr>
                      <th className="py-1 pr-3 font-medium">Produit</th>
                      <th className="py-1 pr-3 font-medium">Prix / kg</th>
                      <th className="py-1 pr-3 font-medium">Stock</th>
                      <th className="py-1 pr-3 font-medium">Vendu</th>
                      <th className="py-1 font-medium">État</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.products.map((p) => (
                      <tr key={p.id} className="border-t border-line-soft">
                        <td className="py-1.5 pr-3">{p.name}</td>
                        <td className="py-1.5 pr-3 tabular-nums">{fcfa(p.pricePerKg)}</td>
                        <td className="py-1.5 pr-3 tabular-nums">{p.quantityKg} kg</td>
                        <td className="py-1.5 pr-3 tabular-nums">
                          {p.soldKg} kg · {fcfa(p.soldFcfa)}
                        </td>
                        <td className="py-1.5">
                          <Badge tone={PRODUCT_STATE[p.status].tone}>
                            {PRODUCT_STATE[p.status].label}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {d.withdrawals.length > 0 && (
            <div>
              <h3 className="text-[13px] font-medium text-ink">Derniers retraits</h3>
              <ul className="mt-2 flex flex-col gap-1 text-table">
                {d.withdrawals.map((w) => (
                  <li key={w.id}>
                    {dateTime(w.createdAt)} · {fcfa(w.amountFcfa)} vers{' '}
                    {w.destinationKind === 'orange_money' ? 'Orange Money' : 'Wave'} ·{' '}
                    {WITHDRAWAL_STATE[w.status] ?? w.status}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {d.confidential && <Confidential c={d.confidential} />}
          <div>
            <h3 className="text-[13px] font-medium text-ink">Historique des décisions</h3>
            <ul className="mt-2 flex flex-col gap-1 text-table">
              {d.history.length === 0 && (
                <li className="text-ink-muted">Aucune décision enregistrée.</li>
              )}
              {d.history.map((h) => (
                <li key={h.id}>
                  {dateTime(h.createdAt)} · {ACTION_LABEL[h.action] ?? h.action}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Modal>
  );
}
const PRODUCT_STATE: Record<
  UserDetail['products'][number]['status'],
  { label: string; tone: BadgeTone }
> = {
  active: { label: 'En vente', tone: 'green' },
  paused: { label: 'En pause', tone: 'amber' },
  draft: { label: 'Brouillon', tone: 'grey' },
  archived: { label: 'Archivé', tone: 'grey' },
};
const WITHDRAWAL_STATE: Record<string, string> = {
  pending_review: 'en attente',
  second_review: 'second contrôle',
  pending: 'envoyé',
  done: 'payé',
  failed: 'échec',
  rejected: 'refusé',
};
function Field({ k, v }: { k: string; v: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[12px] text-ink-muted">{k}</p>
      <p className="truncate font-medium">{v}</p>
    </div>
  );
}

const ORDER_STATE: Record<string, string> = {
  pending_payment: 'paiement en attente',
  confirmed: 'confirmée',
  preparing: 'en préparation',
  in_transit: 'en livraison',
  ready_for_pickup: 'prête au retrait',
  delivered: 'livrée',
  picked_up: 'retirée',
  cancelled: 'annulée',
  disputed: 'en litige',
};
const DISPUTE_STATE: Record<string, string> = {
  open: 'ouvert',
  in_progress: 'en cours',
  resolved: 'résolu',
};

/** Fiche confidentielle (Super Admin) : chaque ouverture est inscrite au registre d'audit. */
function Confidential({ c }: { c: UserConfidential }) {
  return (
    <section className="rounded-card border border-line p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[13px] font-medium text-ink">Fiche confidentielle</h3>
        <span className="text-[12px] text-ink-faint">Super Admin · consultation tracée</span>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <Field k="Téléphone" v={c.phone} />
        <Field k="Email" v={c.email ?? '—'} />
        <Field k="Département" v={c.department ?? '—'} />
        {c.surfaceHa !== null && <Field k="Surface" v={`${c.surfaceHa} ha`} />}
        <Field
          k="Profil visible par"
          v={c.profileVisibility === 'all' ? 'Tous' : 'Comptes vérifiés'}
        />
        <Field k="Code PIN" v={c.hasPin ? 'Défini' : 'Non défini'} />
        {c.kiosk && <Field k="Kiosque exploité" v={c.kiosk.name} />}
        {c.deletionRequestedAt && (
          <Field k="Suppression demandée" v={dateTime(c.deletionRequestedAt)} />
        )}
      </div>
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
        <div>
          <p className="text-[12px] text-ink-muted">Adresses</p>
          <ul className="mt-1 flex flex-col gap-1 text-table">
            {c.addresses.length === 0 && <li className="text-ink-muted">Aucune adresse</li>}
            {c.addresses.map((a) => (
              <li key={a.id}>
                {a.label} · {a.line}
                {a.landmark && <span className="text-ink-muted"> ({a.landmark})</span>}
                {a.contactPhone && <span className="text-ink-muted"> · {a.contactPhone}</span>}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="text-[12px] text-ink-muted">Numéros de versement</p>
          <ul className="mt-1 flex flex-col gap-1 text-table">
            {c.payoutDestinations.length === 0 && <li className="text-ink-muted">Aucun retrait</li>}
            {c.payoutDestinations.map((p) => (
              <li key={`${p.kind}${p.phone}`} className="tabular-nums">
                {p.kind === 'orange_money' ? 'Orange Money' : 'Wave'} · {p.phone}{' '}
                <span className="text-ink-muted">
                  ({p.count} retrait{p.count > 1 ? 's' : ''})
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {c.recentOrders.length > 0 && (
        <div className="mt-4">
          <p className="text-[12px] text-ink-muted">Commandes récentes</p>
          <ul className="mt-1 flex flex-col gap-1 text-table">
            {c.recentOrders.map((o) => (
              <li key={`${o.side}${o.id}`} className="tabular-nums">
                {dateTime(o.createdAt)} · #{o.reference} · {o.side} · {fcfa(o.totalFcfa)} ·{' '}
                <span className="text-ink-muted">{ORDER_STATE[o.status] ?? o.status}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {c.disputes.length > 0 && (
        <div className="mt-4">
          <p className="text-[12px] text-ink-muted">Litiges</p>
          <ul className="mt-1 flex flex-col gap-1 text-table">
            {c.disputes.map((x) => (
              <li key={x.id}>
                {x.reference} · {DISPUTE_STATE[x.status] ?? x.status}
                {x.refundFcfa > 0 && ` · remboursé ${fcfa(x.refundFcfa)}`}
              </li>
            ))}
          </ul>
        </div>
      )}
      {c.kycDocuments.length > 0 && (
        <p className="mt-4 text-table">
          <span className="text-ink-muted">Pièces KYC : </span>
          {c.kycDocuments.map((k) => DOC_LABEL[k.type] ?? k.type).join(', ')}
        </p>
      )}
    </section>
  );
}
