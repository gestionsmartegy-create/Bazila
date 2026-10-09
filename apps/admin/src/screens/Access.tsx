import { ROLE_PERMISSIONS, toE164Senegal, type StaffRole } from '@bazila/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '../lib/api';
import {
  getTeam,
  inviteMember,
  removeMember,
  reviewMember,
  setMemberGrant,
  setMemberRole,
  type TeamMember,
} from '../lib/admin-api';
import { useMe } from '../lib/auth';
import { dateTime, downloadCsv } from '../lib/format';
import {
  Badge,
  Banner,
  Button,
  Card,
  Empty,
  ErrorNote,
  Kpi,
  Loading,
  Modal,
  PageHeader,
  Table,
  Tabs,
  useToast,
  type BadgeTone,
} from '../ui';

/** Matrice du Figma (A13, S07, S08) : ce que chaque rôle peut faire, et ce qui lui est interdit. */
const ROLES: Record<
  StaffRole,
  {
    tone: BadgeTone;
    title: string;
    text: string;
    allowed: string[];
    denied: string[];
    footer: string;
  }
> = {
  super_admin: {
    tone: 'lavender',
    title: 'Gouvernance',
    text: 'Responsable de la gouvernance, des politiques et des accès exceptionnels.',
    allowed: [
      'Gérer les rôles internes et les politiques de sécurité',
      'Valider ou révoquer les accès à privilège',
      'Superviser le journal d’audit et les exceptions',
      'Paramétrer les seuils de double validation',
    ],
    denied: [
      'Approuver seul un paiement au-delà du seuil',
      'Effacer ou altérer une piste d’audit',
      'Voir un PIN, un OTP ou un code utilisateur',
    ],
    footer:
      'Code SMS + PIN à chaque connexion · revue des droits tous les 90 jours · toute élévation est journalisée',
  },
  admin: {
    tone: 'green',
    title: 'Opérations',
    text: 'Pilote les opérations quotidiennes dans les limites définies par la gouvernance.',
    allowed: [
      'Traiter KYC et litiges standard',
      'Valider un kiosque après contrôles (si habilité)',
      'Approuver paiements et exceptions (si habilité)',
      'Gérer utilisateurs et accès opérationnels',
    ],
    denied: [
      'Modifier les politiques de sécurité',
      'Accorder un rôle Super Admin',
      'Confirmer seul un paiement au-delà du seuil',
    ],
    footer: 'Seuils et double validation pour les risques',
  },
  support: {
    tone: 'grey',
    title: 'Assistance',
    text: 'Résout les demandes sans exposition des secrets ni accès financier direct.',
    allowed: [
      'Consulter le statut utile d’un compte ou d’une commande',
      'Envoyer la marche de réinitialisation par SMS',
      'Préparer une récupération de compte',
      'Escalader vers Admin ou Super Admin',
    ],
    denied: [
      'Voir ou définir un PIN, un OTP',
      'Valider un paiement ou un retrait',
      'Activer ou suspendre un kiosque, modifier une identité',
    ],
    footer: 'Preuve d’identité, consentement ou escalade documentée',
  },
};
const GRANTS = [
  ['payouts.approve', 'Approuver les paiements'],
  ['kiosks.activate', 'Activer les kiosques'],
  ['security.view', 'Consulter la sécurité'],
  ['security.manage', 'Gérer la sécurité'],
] as const;

/** US-WEB-010 · Accès & rôles (A13). */
export function Access() {
  const q = useQuery({ queryKey: ['team'], queryFn: getTeam });
  const [role, setRole] = useState<StaffRole>('super_admin');
  const [inviting, setInviting] = useState(false);
  const [member, setMember] = useState<TeamMember | null>(null);
  const d = q.data;
  const r = ROLES[role];
  return (
    <>
      <PageHeader
        eyebrow="A13 · Gouvernance interne"
        title="Accès & rôles"
        subtitle="Attribuez le juste niveau d’accès, avec des contrôles vérifiables pour chaque équipe."
      />
      <Banner
        tone="plum"
        title="Un rôle donne le minimum nécessaire, jamais un accès permanent à tout."
        action={
          <Button variant="light" className="w-56" onClick={() => setInviting(true)}>
            Inviter un collaborateur
          </Button>
        }
      >
        Gouvernance, opérations et support séparés ; double validation et audit pour les actions
        sensibles.
      </Banner>
      {q.error ? <ErrorNote error={q.error} /> : null}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Kpi
          tone="lavender"
          value={d?.counts.super_admin ?? '—'}
          label="Super Admin"
          hint="Gouvernance"
          onClick={() => setRole('super_admin')}
        />
        <Kpi
          tone="green"
          value={d?.counts.admin ?? '—'}
          label="Admins opérationnels"
          hint="Opérations"
          onClick={() => setRole('admin')}
        />
        <Kpi
          tone="ink"
          value={d?.counts.support ?? '—'}
          label="Agents Support"
          hint="Assistance"
          onClick={() => setRole('support')}
        />
        <Kpi
          tone="amber"
          value={d?.counts.temporary ?? '—'}
          label="Accès temporaires actifs"
          hint="Aucun accès temporaire en place"
        />
      </div>
      <Tabs
        label="Rôle"
        value={role}
        onChange={setRole}
        items={[
          { value: 'super_admin', label: 'Super Admin' },
          { value: 'admin', label: 'Admin' },
          { value: 'support', label: 'Support' },
        ]}
      />
      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card className="p-5">
          <p className="text-eyebrow uppercase">Rôle sélectionné · {r.title}</p>
          <h2 className="mt-2 text-[22px] font-semibold">
            {role === 'super_admin' ? 'Super Admin' : role === 'admin' ? 'Admin' : 'Support'}
          </h2>
          <p className="mt-2 text-body">{r.text}</p>
          <h3 className="mt-4 font-semibold">Autorisé</h3>
          <ul className="mt-1 list-disc pl-5 text-table">
            {r.allowed.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <h3 className="mt-4 font-semibold">Interdit ou limité</h3>
          <ul className="mt-1 list-disc pl-5 text-table">
            {r.denied.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <p className="mt-4 text-table font-semibold">{r.footer}</p>
          <p className="mt-2 text-[12px] text-ink-muted">
            Permissions techniques : {ROLE_PERMISSIONS[role].length} (appliquées par le serveur).
          </p>
        </Card>
        <Card className="p-5">
          <h2 className="text-h2">Qui valide quoi ?</h2>
          <ol className="mt-3 flex flex-col gap-3 text-body">
            <li>
              <b>1. Support</b>
              <br />
              Documente et escalade les demandes sensibles.
            </li>
            <li>
              <b>2. Admin</b>
              <br />
              Décide les opérations autorisées dans les seuils.
            </li>
            <li>
              <b>3. Super Admin</b>
              <br />
              Gère les exceptions, politiques et droits.
            </li>
          </ol>
        </Card>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex-1 text-h2">Équipe interne · Accès en cours</h2>
        <Button
          disabled={!d}
          onClick={() =>
            d &&
            downloadCsv('revue-des-acces.csv', [
              [
                'Collaborateur',
                'Téléphone',
                'Rôle',
                'Habilitations',
                'Protection',
                'Dernière connexion',
                'Dernière revue',
                'Revue due',
              ],
              ...d.members.map((m) => [
                m.name,
                m.phone,
                m.roleLabel,
                m.grants.join(' '),
                m.protection,
                m.lastActivityAt,
                m.lastReviewAt,
                m.reviewDue ? 'oui' : 'non',
              ]),
            ])
          }
        >
          Exporter la revue
        </Button>
      </div>
      {!d ? (
        <Loading />
      ) : d.members.length === 0 ? (
        <Empty title="Aucun membre." />
      ) : (
        <Table head={['Collaborateur', 'Rôle', 'Protection', 'Dernière activité', 'Revue d’accès']}>
          {d.members.map((m) => (
            <tr key={m.id}>
              <td>
                <p className="font-medium">{m.name}</p>
                <p className="text-ink-muted">
                  {m.grants.length
                    ? m.grants.map((g) => GRANTS.find(([k]) => k === g)?.[1] ?? g).join(' · ')
                    : 'Aucune habilitation'}
                </p>
              </td>
              <td>
                <Badge tone={ROLES[m.role].tone}>{m.roleLabel}</Badge>
              </td>
              <td>
                <Badge tone={m.protection === 'Aucune' ? 'coral' : 'green'}>{m.protection}</Badge>
              </td>
              <td>{m.lastActivityAt ? dateTime(m.lastActivityAt) : 'Jamais connecté'}</td>
              <td className="flex items-center gap-2">
                <Button size="sm" onClick={() => setMember(m)}>
                  Voir
                </Button>
                <Badge tone={m.reviewDue ? 'amber' : 'green'}>
                  {m.reviewDue ? 'À revoir' : 'À jour'}
                </Badge>
              </td>
            </tr>
          ))}
        </Table>
      )}
      <p className="text-table">
        Les droits sont revus tous les 90 jours et immédiatement lors d’un changement de poste ou
        d’un départ.
      </p>
      {inviting && <Invite onClose={() => setInviting(false)} />}
      {member && <MemberPanel m={member} onClose={() => setMember(null)} />}
    </>
  );
}

const fail = (e: unknown) =>
  (
    ({
      self: 'Action impossible sur votre propre compte.',
      last_super_admin: 'Il doit rester au moins un Super Admin.',
      already_staff: 'Ce numéro fait déjà partie de l’équipe.',
    }) as Record<string, string>
  )[e instanceof ApiError ? String(e.body?.error) : ''] ?? 'L’action a échoué.';

/** Invitation : formulaire minimal (non conçu dans les maquettes, à valider en revue). */
function Invite({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState({
    phone: '',
    role: 'support' as StaffRole,
    firstName: '',
    lastName: '',
  });
  const m = useMutation({
    mutationFn: () =>
      inviteMember({
        phone: toE164Senegal(f.phone),
        role: f.role,
        ...(f.firstName.trim() ? { firstName: f.firstName.trim() } : {}),
        ...(f.lastName.trim() ? { lastName: f.lastName.trim() } : {}),
      }),
    onSuccess: async () => {
      toast('Invitation envoyée par SMS');
      await qc.invalidateQueries({ queryKey: ['team'] });
      onClose();
    },
    onError: (e) => toast(fail(e), 'err'),
  });
  return (
    <Modal
      width="max-w-lg"
      eyebrow="Gouvernance interne"
      title="Inviter un collaborateur"
      onClose={onClose}
      footer={
        <Button
          variant="primary"
          disabled={f.phone.replace(/\D/g, '').length < 9 || m.isPending}
          onClick={() => m.mutate()}
        >
          Envoyer l’invitation
        </Button>
      }
    >
      <div className="flex flex-col gap-3 pb-2 text-table">
        <label className="flex flex-col gap-1">
          Téléphone
          <input
            value={f.phone}
            onChange={(e) => setF({ ...f, phone: e.target.value })}
            placeholder="77 123 45 67"
            className="h-10 rounded-ctl border border-line px-3 text-body outline-none focus:border-action"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            Prénom
            <input
              value={f.firstName}
              onChange={(e) => setF({ ...f, firstName: e.target.value })}
              className="h-10 rounded-ctl border border-line px-3 text-body"
            />
          </label>
          <label className="flex flex-col gap-1">
            Nom
            <input
              value={f.lastName}
              onChange={(e) => setF({ ...f, lastName: e.target.value })}
              className="h-10 rounded-ctl border border-line px-3 text-body"
            />
          </label>
        </div>
        <label className="flex flex-col gap-1">
          Rôle
          <select
            value={f.role}
            onChange={(e) => setF({ ...f, role: e.target.value as StaffRole })}
            className="h-10 rounded-ctl border border-line px-2"
          >
            <option value="support">Support</option>
            <option value="admin">Admin</option>
            <option value="super_admin">Super Admin</option>
          </select>
        </label>
        <p className="text-ink-muted">
          La personne reçoit un SMS ; elle se connecte avec son numéro, le code SMS puis son PIN.
        </p>
      </div>
    </Modal>
  );
}

function MemberPanel({ m, onClose }: { m: TeamMember; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMe();
  const self = me.data?.userId === m.id;
  const run = useMutation({
    mutationFn: async (fn: () => Promise<unknown>) => fn(),
    onSuccess: async () => qc.invalidateQueries({ queryKey: ['team'] }),
    onError: (e) => toast(fail(e), 'err'),
  });
  const act = (fn: () => Promise<unknown>, ok: string, close = false) =>
    run.mutate(fn, {
      onSuccess: () => {
        toast(ok);
        if (close) onClose();
      },
    });
  return (
    <Modal
      width="max-w-xl"
      eyebrow={m.roleLabel}
      title={m.name}
      onClose={onClose}
      footer={
        !self ? (
          <>
            <Button onClick={() => act(() => reviewMember(m.id), 'Revue d’accès enregistrée')}>
              Marquer comme revu
            </Button>
            <Button
              variant="danger"
              onClick={() =>
                act(() => removeMember(m.id), 'Accès retiré : sessions révoquées', true)
              }
            >
              Retirer l’accès
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-4 pb-2 text-body">
        <p>
          {m.phone} · protection : {m.protection} · dernière revue :{' '}
          {m.lastReviewAt ? dateTime(m.lastReviewAt) : 'jamais'}
        </p>
        {self ? (
          <p className="rounded-ctl bg-amber px-3 py-2 text-amber-ink">
            Vos propres droits sont modifiés par un autre Super Admin.
          </p>
        ) : (
          <>
            <label className="flex items-center gap-3">
              Rôle
              <select
                value={m.role}
                onChange={(e) =>
                  act(() => setMemberRole(m.id, e.target.value as StaffRole), 'Rôle modifié', true)
                }
                className="h-9 rounded-ctl border border-line px-2"
              >
                <option value="support">Support</option>
                <option value="admin">Admin</option>
                <option value="super_admin">Super Admin</option>
              </select>
            </label>
            {m.role !== 'super_admin' && (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 font-semibold">Habilitations individuelles</legend>
                {GRANTS.map(([k, label]) => (
                  <label key={k} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={m.grants.includes(k)}
                      onChange={(e) =>
                        act(
                          () => setMemberGrant(m.id, k, e.target.checked),
                          'Habilitation mise à jour',
                          true,
                        )
                      }
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
