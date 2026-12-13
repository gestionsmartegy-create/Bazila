import { ROLE_PERMISSIONS, toE164Senegal, type Permission, type StaffRole } from '@bazila/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '../lib/api';
import {
  getTeam,
  inviteMember,
  removeMember,
  resetMember2fa,
  setMember2faRequired,
  reviewMember,
  sendAccessLink,
  setMemberPermission,
  setMemberRole,
  type SetupLink,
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
      'Email + mot de passe + code 2FA à chaque connexion · revue des droits tous les 90 jours · toute élévation est journalisée',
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
/** Interrupteurs de permissions, par section de l'admin. */
const PERMISSION_GROUPS: { title: string; items: [Permission, string][] }[] = [
  { title: 'Pilotage', items: [['dashboard.view', 'Voir la vue d’ensemble']] },
  {
    title: 'Utilisateurs',
    items: [
      ['users.view', 'Voir les utilisateurs'],
      ['users.manage', 'Gérer les comptes (suspendre, modifier)'],
    ],
  },
  {
    title: 'Validation KYC',
    items: [
      ['kyc.view', 'Voir les dossiers KYC'],
      ['kyc.decide', 'Valider ou refuser un KYC'],
    ],
  },
  {
    title: 'Commandes et transactions',
    items: [
      ['orders.view', 'Voir les commandes'],
      ['orders.manage', 'Gérer les commandes'],
      ['transactions.view', 'Voir les transactions'],
    ],
  },
  {
    title: 'Paiements',
    items: [
      ['payouts.view', 'Voir les paiements'],
      ['payouts.approve', 'Approuver les paiements'],
    ],
  },
  { title: 'Litiges', items: [['disputes.manage', 'Traiter les litiges']] },
  {
    title: 'Kiosques',
    items: [
      ['kiosks.view', 'Voir les kiosques'],
      ['kiosks.activate', 'Activer les kiosques'],
    ],
  },
  {
    title: 'Support',
    items: [
      ['support.view', 'Voir les tickets'],
      ['support.account_actions', 'Actions sur les comptes clients'],
    ],
  },
  {
    title: 'Sécurité',
    items: [
      ['security.view', 'Consulter la sécurité'],
      ['security.manage', 'Gérer la sécurité'],
    ],
  },
  {
    title: 'Rapports',
    items: [
      ['reports.view', 'Voir les rapports'],
      ['reports.export', 'Exporter les rapports'],
    ],
  },
  {
    title: 'Réglages',
    items: [
      ['settings.view', 'Voir les réglages'],
      ['settings.manage', 'Modifier les réglages'],
    ],
  },
];
const PERMISSION_LABEL = new Map(PERMISSION_GROUPS.flatMap((g) => g.items));

/** Ajouts et retraits par rapport au rôle, pour le résumé de la liste. */
const permissionChanges = (m: TeamMember) => {
  if (m.role === 'super_admin') return 'Tous les droits';
  const base = ROLE_PERMISSIONS[m.role];
  const added = m.permissions.filter((p) => !base.includes(p));
  const removed = base.filter((p) => !m.permissions.includes(p));
  const parts = [
    ...added.map((p) => `+ ${PERMISSION_LABEL.get(p) ?? p}`),
    ...removed.map((p) => `− ${PERMISSION_LABEL.get(p) ?? p}`),
  ];
  return parts.length ? parts.join(' · ') : 'Droits du rôle';
};

/** Interrupteur accessible (rôle « switch »). */
function Toggle({
  on,
  label,
  disabled,
  onChange,
}: {
  on: boolean;
  label: string;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-10 shrink-0 rounded-full transition-colors duration-150 disabled:opacity-50 ${on ? 'bg-action' : 'bg-line'}`}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] duration-150 ${on ? 'left-[18px]' : 'left-0.5'}`}
      />
    </button>
  );
}

const ROLE_NAME: Record<StaffRole, string> = {
  support: 'Support',
  admin: 'Admin',
  super_admin: 'Super Admin',
};

/** US-WEB-010 · Accès & rôles (A13). */
export function Access() {
  const q = useQuery({ queryKey: ['team'], queryFn: getTeam });
  const [role, setRole] = useState<StaffRole>('super_admin');
  const [inviting, setInviting] = useState(false);
  const [memberId, setMemberId] = useState<string | null>(null);
  const d = q.data;
  // Toujours la version à jour : la fiche suit chaque changement sans être rouverte.
  const member = d?.members.find((x) => x.id === memberId) ?? null;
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
        title="Chaque collaborateur reçoit le rôle minimum pour son travail"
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
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card className="p-5">
          <p className="text-[12px] text-ink-faint">Rôle sélectionné · {r.title}</p>
          <h2 className="mt-2 text-[22px] font-medium">
            {role === 'super_admin' ? 'Super Admin' : role === 'admin' ? 'Admin' : 'Support'}
          </h2>
          <p className="mt-2 text-body">{r.text}</p>
          <h3 className="mt-4 font-medium">Autorisé</h3>
          <ul className="mt-1 list-disc pl-5 text-table">
            {r.allowed.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <h3 className="mt-4 font-medium">Interdit ou limité</h3>
          <ul className="mt-1 list-disc pl-5 text-table">
            {r.denied.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <p className="mt-4 text-table font-medium">{r.footer}</p>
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
                'Email',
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
                m.access.email ?? '',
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
        <Empty title="Aucun membre" />
      ) : (
        <Table head={['Collaborateur', 'Rôle', 'Protection', 'Dernière activité', 'Revue d’accès']}>
          {d.members.map((m) => (
            <tr key={m.id}>
              <td>
                <p className="font-medium">{m.name}</p>
                <p className="text-ink-muted">
                  {m.access.email ?? 'Pas d’accès email'} · {permissionChanges(m)}
                </p>
              </td>
              <td>
                <Badge tone={ROLES[m.role].tone}>{m.roleLabel}</Badge>
              </td>
              <td>
                <Badge tone={protectionTone(m)}>{m.protection}</Badge>
              </td>
              <td>{m.lastActivityAt ? dateTime(m.lastActivityAt) : 'Jamais connecté'}</td>
              <td className="flex items-center gap-2">
                <Button size="sm" onClick={() => setMemberId(m.id)}>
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
      {member && <MemberPanel m={member} onClose={() => setMemberId(null)} />}
    </>
  );
}

const protectionTone = (m: TeamMember): BadgeTone =>
  m.access.totpEnabled ? 'green' : m.access.email ? 'amber' : 'coral';

const inputCls =
  'h-10 rounded-ctl border border-line px-3 text-body outline-none focus:border-action';
const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

/** Lien d'activation : envoyé par SMS au collaborateur, affiché ici pour le transmettre autrement. */
function LinkResult({ link }: { link: SetupLink }) {
  const toast = useToast();
  return (
    <div
      className={`flex flex-col gap-2 rounded-ctl p-3 text-table ${link.emailSent === false ? 'bg-amber text-amber-ink' : 'bg-mint text-mint-ink'}`}
    >
      <p className="font-medium">
        {link.emailSent === false
          ? 'L’email n’a pas pu partir : transmettez ce lien au collaborateur'
          : 'Lien d’activation envoyé par email au collaborateur'}
      </p>
      <code className="break-all rounded bg-surface px-2 py-1 font-mono text-[12px] text-ink">
        {link.setupUrl}
      </code>
      <p>
        Valable {link.expiresInHours} h, une seule fois. Le collaborateur y choisit son mot de
        passe, puis active la 2FA à sa première connexion.
      </p>
      <Button
        size="sm"
        className="self-start"
        onClick={() =>
          void navigator.clipboard
            ?.writeText(link.setupUrl)
            .then(() => toast('Lien copié'))
            .catch(() => toast('Copie impossible : sélectionnez le lien', 'err'))
        }
      >
        Copier le lien
      </Button>
    </div>
  );
}

const fail = (e: unknown) =>
  (
    ({
      self: 'Action impossible sur votre propre compte.',
      last_super_admin: 'Il doit rester au moins un Super Admin.',
      already_staff: 'Ce numéro fait déjà partie de l’équipe.',
      email_taken: 'Cet email est déjà utilisé par un autre collaborateur.',
      email_required: 'Indiquez l’email professionnel du collaborateur.',
      suspended: 'Ce compte est suspendu : réactivez-le avant de lui donner un accès.',
      no_access: 'Ce collaborateur n’a pas encore d’accès email.',
    }) as Record<string, string>
  )[e instanceof ApiError ? String(e.body?.error) : ''] ?? 'L’action a échoué.';

/** Invitation : formulaire minimal (non conçu dans les maquettes, à valider en revue). */
function Invite({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState({
    phone: '',
    email: '',
    role: 'support' as StaffRole,
    firstName: '',
    lastName: '',
    require2fa: true,
  });
  const [link, setLink] = useState<SetupLink | null>(null);
  const m = useMutation({
    mutationFn: () =>
      inviteMember({
        phone: toE164Senegal(f.phone),
        email: f.email.trim().toLowerCase(),
        role: f.role,
        require2fa: f.require2fa,
        ...(f.firstName.trim() ? { firstName: f.firstName.trim() } : {}),
        ...(f.lastName.trim() ? { lastName: f.lastName.trim() } : {}),
      }),
    onSuccess: async (r) => {
      toast(
        r.emailSent === false
          ? 'Invitation créée : lien à transmettre'
          : 'Invitation envoyée par email',
      );
      setLink({ setupUrl: r.setupUrl, expiresInHours: r.expiresInHours, emailSent: r.emailSent });
      await qc.invalidateQueries({ queryKey: ['team'] });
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
        link ? (
          <Button variant="primary" onClick={onClose}>
            Terminer
          </Button>
        ) : (
          <Button
            variant="primary"
            disabled={f.phone.replace(/\D/g, '').length < 9 || !isEmail(f.email) || m.isPending}
            onClick={() => m.mutate()}
          >
            Envoyer l’invitation
          </Button>
        )
      }
    >
      {link ? (
        <div className="pb-2">
          <LinkResult link={link} />
        </div>
      ) : (
        <div className="flex flex-col gap-3 pb-2 text-table">
          <label className="flex flex-col gap-1">
            Email professionnel
            <input
              type="email"
              value={f.email}
              onChange={(e) => setF({ ...f, email: e.target.value })}
              placeholder="prenom@bazila.sn"
              className={inputCls}
            />
          </label>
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
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={f.require2fa}
              onChange={(e) => setF({ ...f, require2fa: e.target.checked })}
            />
            Exiger la 2FA à la connexion
          </label>
          <p className="text-ink-muted">
            La personne reçoit par email un lien pour choisir son mot de passe (et un SMS pour la
            prévenir).{' '}
            {f.require2fa
              ? 'À sa première connexion, elle active la 2FA avec une application d’authentification.'
              : 'Elle se connectera avec son email et son mot de passe, sans 2FA.'}
          </p>
        </div>
      )}
    </Modal>
  );
}

/** Met à jour le membre dans la liste dès la réponse du serveur (la case et le rôle changent tout de suite). */
const useApplyMember = () => {
  const qc = useQueryClient();
  return async (r: unknown) => {
    if (r && typeof r === 'object' && 'id' in r && 'access' in r) {
      const next = r as TeamMember;
      qc.setQueryData<Awaited<ReturnType<typeof getTeam>>>(['team'], (old) =>
        old
          ? { ...old, members: old.members.map((x) => (x.id === next.id ? { ...x, ...next } : x)) }
          : old,
      );
    }
    await qc.invalidateQueries({ queryKey: ['team'] });
  };
};

/** Changement à confirmer avant de l'envoyer. */
interface Pending {
  title: string;
  detail?: string;
  confirmLabel: string;
  danger?: boolean;
  run: () => void;
}

function ConfirmBar({ p, onCancel }: { p: Pending; onCancel: () => void }) {
  return (
    <div
      role="alertdialog"
      aria-label={p.title}
      className="flex flex-col gap-3 rounded-ctl border border-line bg-amber px-4 py-3 text-amber-ink"
    >
      <div>
        <p className="font-medium">{p.title}</p>
        {p.detail && <p className="text-table">{p.detail}</p>}
      </div>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant={p.danger ? 'danger' : 'primary'}
          onClick={() => {
            p.run();
            onCancel();
          }}
        >
          {p.confirmLabel}
        </Button>
        <Button size="sm" onClick={onCancel}>
          Annuler
        </Button>
      </div>
    </div>
  );
}

function MemberPanel({ m, onClose }: { m: TeamMember; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMe();
  const self = me.data?.userId === m.id;
  const apply = useApplyMember();
  const [pending, setPending] = useState<Pending | null>(null);
  const run = useMutation({
    mutationFn: async (fn: () => Promise<unknown>) => fn(),
    onSuccess: apply,
    onError: async (e) => {
      toast(fail(e), 'err');
      await qc.invalidateQueries({ queryKey: ['team'] });
    },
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
                setPending({
                  title: `Retirer l’accès de ${m.name} ?`,
                  detail:
                    'Ses sessions sont révoquées et il ne pourra plus se connecter à l’admin.',
                  confirmLabel: 'Retirer l’accès',
                  danger: true,
                  run: () =>
                    act(() => removeMember(m.id), 'Accès retiré : sessions révoquées', true),
                })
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
          {m.phone} · dernière revue : {m.lastReviewAt ? dateTime(m.lastReviewAt) : 'jamais'}
        </p>
        {pending && <ConfirmBar p={pending} onCancel={() => setPending(null)} />}
        <AccessSection m={m} self={self} confirm={setPending} />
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
                onChange={(e) => {
                  const role = e.target.value as StaffRole;
                  setPending({
                    title: `Passer ${m.name} en ${ROLE_NAME[role]} ?`,
                    detail:
                      role === 'super_admin'
                        ? 'Un Super Admin a tous les droits, y compris la gestion de l’équipe.'
                        : 'Ses droits changent dès maintenant.',
                    confirmLabel: 'Changer le rôle',
                    run: () =>
                      act(() => setMemberRole(m.id, role), `Rôle modifié : ${ROLE_NAME[role]}`),
                  });
                }}
                className="h-9 rounded-ctl border border-line px-2"
              >
                <option value="support">Support</option>
                <option value="admin">Admin</option>
                <option value="super_admin">Super Admin</option>
              </select>
            </label>
            <PermissionToggles m={m} />
          </>
        )}
      </div>
    </Modal>
  );
}

/**
 * Permissions du membre, une par interrupteur : chaque bascule s'enregistre tout de suite
 * (la case bouge immédiatement, et revient si le serveur refuse).
 */
function PermissionToggles({ m }: { m: TeamMember }) {
  const qc = useQueryClient();
  const toast = useToast();
  const apply = useApplyMember();
  const base = m.role === 'super_admin' ? null : ROLE_PERMISSIONS[m.role];
  const save = useMutation({
    mutationFn: ({ p, on }: { p: Permission; on: boolean }) => setMemberPermission(m.id, p, on),
    onMutate: ({ p, on }) => {
      qc.setQueryData<Awaited<ReturnType<typeof getTeam>>>(['team'], (old) =>
        old
          ? {
              ...old,
              members: old.members.map((x) =>
                x.id === m.id
                  ? {
                      ...x,
                      permissions: on
                        ? [...x.permissions, p]
                        : x.permissions.filter((y) => y !== p),
                    }
                  : x,
              ),
            }
          : old,
      );
    },
    onSuccess: async (r, { p, on }) => {
      toast(`${on ? 'Droit accordé' : 'Droit retiré'} : ${PERMISSION_LABEL.get(p) ?? p}`);
      await apply(r);
    },
    onError: async (e) => {
      toast(fail(e), 'err');
      await qc.invalidateQueries({ queryKey: ['team'] });
    },
  });
  if (!base)
    return (
      <p className="rounded-ctl bg-surface px-3 py-2 text-table text-ink-muted">
        Un Super Admin a tous les droits.
      </p>
    );
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h3 className="font-medium">Autorisations</h3>
        <p className="text-table text-ink-muted">
          Chaque interrupteur s’applique tout de suite. « Modifié » signale un écart avec le rôle{' '}
          {m.roleLabel}.
        </p>
      </div>
      {PERMISSION_GROUPS.map((g) => (
        <div key={g.title} className="flex flex-col gap-1">
          <p className="text-table font-medium text-ink-muted">{g.title}</p>
          {g.items.map(([p, label]) => {
            const on = m.permissions.includes(p);
            const changed = on !== base.includes(p);
            return (
              <div key={p} className="flex items-center gap-3 py-1">
                <span className="flex-1 text-table">
                  {label}
                  {changed && <span className="ml-2 text-ink-muted">· Modifié</span>}
                </span>
                <Toggle
                  on={on}
                  label={label}
                  disabled={save.isPending}
                  onChange={(next) => save.mutate({ p, on: next })}
                />
              </div>
            );
          })}
        </div>
      ))}
    </section>
  );
}

/** API-WEB-017 · Accès email + 2FA d'un collaborateur, géré par un Super Admin. */
function AccessSection({
  m,
  self,
  confirm,
}: {
  m: TeamMember;
  self: boolean;
  confirm: (p: Pending) => void;
}) {
  const toast = useToast();
  const apply = useApplyMember();
  const [email, setEmail] = useState(m.access.email ?? '');
  const [link, setLink] = useState<SetupLink | null>(null);
  const send = useMutation({
    mutationFn: (reset2fa: boolean) =>
      sendAccessLink(m.id, {
        ...(email.trim() && email.trim().toLowerCase() !== m.access.email
          ? { email: email.trim().toLowerCase() }
          : {}),
        reset2fa,
      }),
    onSuccess: async (r) => {
      setLink({ setupUrl: r.setupUrl, expiresInHours: r.expiresInHours, emailSent: r.emailSent });
      toast(r.emailSent === false ? 'Lien créé : à transmettre' : 'Lien envoyé par email');
      await apply(r);
    },
    onError: (e) => toast(fail(e), 'err'),
  });
  const required = useMutation({
    mutationFn: (on: boolean) => setMember2faRequired(m.id, on),
    onSuccess: async (r, on) => {
      toast(
        on
          ? '2FA activée : nouveau QR code à la prochaine connexion'
          : '2FA désactivée : connexion par mot de passe seul',
      );
      await apply(r);
    },
    onError: (e) => toast(fail(e), 'err'),
  });
  const reset = useMutation({
    mutationFn: () => resetMember2fa(m.id),
    onSuccess: async (r) => {
      toast('2FA réinitialisée : nouveau QR code à la prochaine connexion');
      await apply(r);
    },
    onError: (e) => toast(fail(e), 'err'),
  });
  const a = m.access;
  return (
    <section className="flex flex-col gap-3 rounded-ctl border border-line p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-medium">Accès à la console</h3>
        <Badge tone={protectionTone(m)}>{m.protection}</Badge>
      </div>
      <p className="text-table text-ink-muted">
        {a.email ? `Email : ${a.email}` : 'Aucun accès email pour le moment.'}
        {a.totpEnabled ? ` · ${a.recoveryCodesLeft} code(s) de secours restant(s)` : ''}
      </p>
      {a.totpEnabled && a.recoveryCodesLeft <= 3 && (
        <p className="rounded-ctl bg-amber px-3 py-2 text-table text-amber-ink">
          Peu de codes de secours : réinitialisez la 2FA pour en générer de nouveaux.
        </p>
      )}
      {self ? (
        <p className="text-table text-ink-muted">
          Votre propre accès est géré par un autre Super Admin.
        </p>
      ) : (
        <>
          <label className="flex flex-col gap-1 text-table">
            Email professionnel
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="prenom@bazila.sn"
              className={inputCls}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="primary"
              disabled={!isEmail(email) || send.isPending || m.suspended}
              onClick={() => send.mutate(false)}
            >
              {a.email ? 'Envoyer un lien « mot de passe oublié »' : 'Créer l’accès email'}
            </Button>
            {a.email && a.totpRequired && (
              <Button
                size="sm"
                disabled={reset.isPending || !a.totpEnabled}
                onClick={() =>
                  confirm({
                    title: `Réinitialiser la 2FA de ${m.name} ?`,
                    detail:
                      'Son application actuelle ne marchera plus : il scannera un nouveau QR code.',
                    confirmLabel: 'Réinitialiser',
                    danger: true,
                    run: () => reset.mutate(),
                  })
                }
              >
                Réinitialiser la 2FA (téléphone perdu)
              </Button>
            )}
          </div>
          {a.email && (
            <label className="flex items-center gap-2 text-table">
              <input
                type="checkbox"
                checked={a.totpRequired}
                disabled={required.isPending}
                onChange={(e) => {
                  const on = e.target.checked;
                  confirm({
                    title: on
                      ? `Activer la 2FA pour ${m.name} ?`
                      : `Désactiver la 2FA pour ${m.name} ?`,
                    detail: on
                      ? 'À sa prochaine connexion, il scannera un QR code avec une application d’authentification.'
                      : 'Il se connectera avec son email et son mot de passe seulement. Son application actuelle est effacée.',
                    confirmLabel: on ? 'Activer la 2FA' : 'Désactiver la 2FA',
                    danger: !on,
                    run: () => required.mutate(on),
                  });
                }}
              />
              Exiger la 2FA à la connexion
            </label>
          )}
          {link && <LinkResult link={link} />}
        </>
      )}
    </section>
  );
}
