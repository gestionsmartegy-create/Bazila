import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import {
  decideFranchise,
  getUser,
  getUsersPage,
  logoutAll,
  reactivateUser,
  setRole,
  suspendUser,
} from '../lib/admin-api';
import { useCan } from '../lib/auth';
import { ago, dateTime, num, pct } from '../lib/format';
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
} from '../ui';
import { ACTION_LABEL, PROFILE_LABEL, USER_STATE } from './labels';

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
        <Empty title="Aucun utilisateur ne correspond.">
          Modifiez la recherche ou les filtres.
        </Empty>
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
function UserPanel({ id, onClose }: { id: string; onClose: () => void }) {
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
            <div className="rounded-card bg-amber p-4">
              <p className="font-semibold">Demande « Devenir franchisé » en attente</p>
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
              <h3 className="text-eyebrow uppercase">Appareils connus</h3>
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
              <h3 className="text-eyebrow uppercase">Activité</h3>
              <p className="mt-2 text-table">
                {d.productsCount} produits · {d.offersCount} offres · {d.kycDocCount} pièces KYC
              </p>
            </div>
          </div>
          <div>
            <h3 className="text-eyebrow uppercase">Historique des décisions</h3>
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
function Field({ k, v }: { k: string; v: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[12px] text-ink-muted">{k}</p>
      <p className="truncate font-medium">{v}</p>
    </div>
  );
}
