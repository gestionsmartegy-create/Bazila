import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { getAudit, getSecurity } from '../lib/admin-api';
import { dateTime, num } from '../lib/format';
import {
  Badge,
  Button,
  Card,
  CardTitle,
  Empty,
  ErrorNote,
  Kpi,
  Loading,
  Modal,
  PageHeader,
  Table,
} from '../ui';
import { ACTION_LABEL } from './labels';

const LEVEL = {
  eleve: { label: 'Élevé', tone: 'coral' },
  moyen: { label: 'Moyen', tone: 'amber' },
  info: { label: 'Info', tone: 'lavender' },
} as const;

/** US-WEB-011 · Sécurité & accès (A14). */
export function Security() {
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ['security'], queryFn: getSecurity });
  const [audit, setAudit] = useState(false);
  const d = q.data;
  return (
    <>
      <PageHeader
        eyebrow="A14 · Protection de la plateforme"
        title="Sécurité & accès"
        subtitle="Surveillez les sessions, récupérations de compte et changements sensibles."
      />
      {q.error ? <ErrorNote error={q.error} /> : null}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Kpi
          tone="green"
          value={
            d?.kpis.protectedPct === null || !d
              ? '—'
              : `${d.kpis.protectedPct.toLocaleString('fr-FR')} %`
          }
          label="Comptes de l’équipe protégés"
          hint={d ? `${d.kpis.staff} membres · ${d.kpis.twoFactor} avec 2FA` : ''}
        />
        <Kpi
          tone="coral"
          value={d ? num(d.kpis.recoveries) : '—'}
          label="Récupérations à contrôler"
          hint="Changements de téléphone"
          onClick={() => void navigate({ to: '/support' })}
        />
        <Kpi
          tone="amber"
          value={d ? num(d.kpis.loginAlerts) : '—'}
          label="Alertes de connexion"
          hint="Nouvel appareil (7 jours)"
        />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardTitle
            action={
              <Button size="sm" onClick={() => setAudit(true)}>
                Ouvrir le registre d’audit
              </Button>
            }
          >
            Décisions de sécurité · File à examiner
          </CardTitle>
          <div className="flex flex-col gap-3 p-5">
            {!d ? (
              <Loading />
            ) : d.decisions.length === 0 ? (
              <p className="text-body text-ink-muted">Aucun signal à examiner.</p>
            ) : (
              d.decisions.map((x) => (
                <div
                  key={x.kind + x.id}
                  className="flex items-center gap-3 rounded-card border border-line p-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{x.title}</p>
                    <p className="text-table">
                      {x.detail} · {dateTime(x.at)}
                    </p>
                  </div>
                  <Badge tone={LEVEL[x.level].tone}>{LEVEL[x.level].label}</Badge>
                  {x.kind === 'recovery' && (
                    <Button size="sm" onClick={() => void navigate({ to: '/support' })}>
                      Examiner
                    </Button>
                  )}
                </div>
              ))
            )}
          </div>
        </Card>
        <Card>
          <CardTitle>Politiques d’accès · Contrôles appliqués</CardTitle>
          <ul className="flex flex-col gap-3 p-5 text-body">
            {d?.policies.map((p) => (
              <li key={p.title} className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{p.title}</p>
                  <p className="text-table">{p.text}</p>
                </div>
                <Badge tone={p.active ? 'green' : 'grey'}>{p.active ? 'Actif' : 'Inactif'}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      {audit && <AuditLog onClose={() => setAudit(false)} />}
    </>
  );
}

/** Registre d'audit : lecture seule, aucune action ne peut le modifier. */
function AuditLog({ onClose }: { onClose: () => void }) {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const q = useQuery({
    queryKey: ['audit', page, action],
    queryFn: () => getAudit(page, action || undefined),
    placeholderData: keepPreviousData,
  });
  const d = q.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / d.pageSize)) : 1;
  return (
    <Modal
      width="max-w-5xl"
      eyebrow="Journal immuable des actions privilégiées"
      title="Registre d’audit"
      onClose={onClose}
    >
      <div className="flex flex-col gap-3 pb-4">
        <label className="flex items-center gap-2 text-table">
          Type d’action
          <select
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-ctl border border-line px-2"
          >
            <option value="">Toutes</option>
            <option value="kyc_">KYC</option>
            <option value="payout_">Paiements</option>
            <option value="dispute_">Litiges</option>
            <option value="kiosk_">Kiosques</option>
            <option value="staff_">Équipe</option>
            <option value="support_">Support</option>
            <option value="recovery_">Récupérations</option>
            <option value="settings_">Paramètres</option>
          </select>
        </label>
        {!d ? (
          <Loading />
        ) : d.items.length === 0 ? (
          <Empty title="Aucune entrée." />
        ) : (
          <Table head={['Date', 'Action', 'Par', 'Cible', 'Détails']}>
            {d.items.map((a) => (
              <tr key={a.id}>
                <td className="whitespace-nowrap">{dateTime(a.at)}</td>
                <td>{ACTION_LABEL[a.action] ?? a.action}</td>
                <td>{a.actor}</td>
                <td>{a.target ?? '—'}</td>
                <td
                  className="max-w-[280px] truncate text-ink-muted"
                  title={JSON.stringify(a.details)}
                >
                  {Object.entries(a.details)
                    .filter(([, v]) => v !== null && typeof v !== 'object')
                    .map(([k, v]) => `${k} : ${String(v)}`)
                    .join(' · ')}
                </td>
              </tr>
            ))}
          </Table>
        )}
        {d && d.total > d.pageSize && (
          <div className="flex items-center gap-3 text-table">
            <span>
              {d.total} entrées · page {page} sur {pages}
            </span>
            <Button size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Précédente
            </Button>
            <Button size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              Suivante
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
