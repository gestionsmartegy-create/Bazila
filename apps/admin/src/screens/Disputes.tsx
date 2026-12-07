import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import clsx from 'clsx';
import { useState } from 'react';
import { ApiError } from '../lib/api';
import {
  assignDispute,
  getDisputeAssignees,
  getDisputes,
  mediateDispute,
  requestDisputeInfo,
  resolveDispute,
  type DisputeDto,
  getSettings,
} from '../lib/admin-api';
import { STAFF_ROLE_LABEL } from '@bazila/shared';
import { fcfa } from '../lib/format';
import {
  Badge,
  Banner,
  Button,
  Card,
  ErrorNote,
  Loading,
  Modal,
  PageHeader,
  Select,
  useToast,
} from '../ui';

const age = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
};
const duration = (min: number | null) =>
  min === null
    ? '—'
    : min < 60
      ? `${min} min`
      : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;

/** US-WEB-007 · Litiges (A09) : file priorisée et dossier sélectionné sur la même page. */
export function Disputes() {
  const search = useSearch({ from: '/shell/litiges' });
  const navigate = useNavigate({ from: '/litiges' });
  const q = useQuery({ queryKey: ['disputes'], queryFn: () => getDisputes('all') });
  // Délai cible réglé dans Paramètres (A16), 4 h par défaut.
  const settings = useQuery({ queryKey: ['settings'], queryFn: getSettings });
  const firstResponseH = settings.data?.current.disputeFirstResponseHours ?? 4;
  const [rules, setRules] = useState(false);
  const d = q.data;
  const open = d?.items.filter((x) => x.status === 'open') ?? [];
  const progress = d?.items.filter((x) => x.status === 'in_progress') ?? [];
  const selected = d?.items.find((x) => x.id === search.id) ?? open[0] ?? progress[0] ?? null;
  const select = (id: string) => void navigate({ search: (s) => ({ ...s, id }) });

  return (
    <>
      <PageHeader
        eyebrow="A09 · Service qualité"
        title="Litiges"
        subtitle="Priorisez les dossiers et sécurisez les décisions de résolution."
      />
      {q.error ? <ErrorNote error={q.error} /> : null}
      {!d ? (
        <Loading />
      ) : (
        <>
          <Banner
            tone="coral"
            title={`${open.length + progress.length} litige${open.length + progress.length > 1 ? 's' : ''} ouvert${open.length + progress.length > 1 ? 's' : ''} · Première réponse sous ${firstResponseH} heure${firstResponseH > 1 ? 's' : ''}`}
            action={
              <Button className="w-48" onClick={() => setRules(true)}>
                Règles de résolution
              </Button>
            }
          />
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-3">
            <Column
              title={`Nouvelle demande · ${open.length}`}
              items={open}
              selected={selected?.id}
              onSelect={select}
            />
            <Column
              title={`En investigation · ${progress.length}`}
              items={progress}
              selected={selected?.id}
              onSelect={select}
            />
            <section className="self-start rounded-card border border-line bg-surface p-5 shadow-card">
              <h2 className="text-h2">Résolus aujourd’hui · {d.stats.resolvedToday}</h2>
              <p className="mt-3 text-body">
                {d.stats.resolvedToday} dossier{d.stats.resolvedToday > 1 ? 's' : ''} clôturé
                {d.stats.resolvedToday > 1 ? 's' : ''}
              </p>
              <p className="text-body">Temps moyen : {duration(d.stats.avgResolutionMinutes)}</p>
            </section>
          </div>
          {selected ? (
            <Selected key={selected.id} d={selected} />
          ) : (
            <Card>
              <p className="p-5 text-body text-ink-muted">
                Aucun litige ouvert. Les réclamations des acheteurs apparaissent ici.
              </p>
            </Card>
          )}
        </>
      )}
      {rules && (
        <Modal title="Règles de résolution" onClose={() => setRules(false)} width="max-w-xl">
          <ul className="flex list-disc flex-col gap-2 pb-4 pl-5 text-body">
            <li>
              Priorité <b>Haute</b> : montant supérieur à 100 000 FCFA ou litige ouvert depuis plus
              de 48 heures.
            </li>
            <li>
              Première réponse sous 4 heures : médiation, demande de complément ou résolution.
            </li>
            <li>Les fonds de la commande restent gelés jusqu’à la résolution.</li>
            <li>
              Un remboursement est débité du solde du producteur ; les deux parties sont notifiées.
            </li>
          </ul>
        </Modal>
      )}
    </>
  );
}

function Column({
  title,
  items,
  selected,
  onSelect,
}: {
  title: string;
  items: DisputeDto[];
  selected: string | undefined;
  onSelect: (id: string) => void;
}) {
  return (
    <section className="self-start rounded-card border border-line bg-surface p-4">
      <h2 className="px-1 text-h2">{title}</h2>
      <div className="mt-3 flex flex-col gap-3">
        {items.length === 0 && <p className="px-1 text-table text-ink-muted">Aucun dossier.</p>}
        {items.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => onSelect(x.id)}
            aria-pressed={selected === x.id}
            className={clsx(
              'rounded-card border p-3 text-left transition-colors',
              selected === x.id ? 'border-action bg-line-soft' : 'border-line hover:border-action',
            )}
          >
            <p className="font-medium">
              {x.reference} · {x.urgent ? 'Haute' : 'Moyenne'}
            </p>
            <p className="mt-2 text-table">{x.typeLabel}</p>
            <p className="text-table">
              {x.order
                ? `Commande #${x.order.reference}${x.order.product ? ` · ${x.order.product}` : ''}`
                : '—'}
            </p>
            <p className="mt-2 text-[12px] font-medium">
              {x.assignee?.name ?? 'Non assigné'} · {age(x.createdAt)}
            </p>
          </button>
        ))}
      </div>
    </section>
  );
}

type Mode = 'view' | 'info' | 'resolve' | 'mediate' | 'assign';

function Selected({ d }: { d: DisputeDto }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [mode, setMode] = useState<Mode>('view');
  const [to, setTo] = useState<'buyer' | 'producer' | 'both'>('buyer');
  const [text, setText] = useState('');
  const [resolution, setResolution] = useState<'refund_full' | 'refund_partial' | 'rejected'>(
    'refund_partial',
  );
  const [amount, setAmount] = useState('');
  const [assignee, setAssignee] = useState('');
  const team = useQuery({
    queryKey: ['dispute-assignees'],
    queryFn: getDisputeAssignees,
    enabled: mode === 'assign',
  });
  const m = useMutation({
    mutationFn: async (fn: () => Promise<unknown>) => fn(),
    onSuccess: async () => {
      setMode('view');
      setText('');
      await qc.invalidateQueries({ queryKey: ['disputes'] });
      await qc.invalidateQueries({ queryKey: ['inbox'] });
    },
    onError: (e) =>
      toast(
        e instanceof ApiError && e.body?.error === 'refund_required'
          ? 'Indiquez le montant du remboursement partiel.'
          : 'L’action n’a pas été enregistrée.',
        'err',
      ),
  });
  const run = (fn: () => Promise<unknown>, ok: string) =>
    m.mutate(fn, { onSuccess: () => toast(ok) });
  const resolved = d.status === 'resolved';

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[12px] text-ink-faint">Dossier sélectionné · {d.reference}</p>
          <h2 className="mt-2 text-[22px] font-medium">{d.typeLabel}</h2>
        </div>
        {d.urgent && <Badge tone="coral">Urgent</Badge>}
        <Badge tone={d.firstResponseAt ? 'green' : 'amber'}>
          {d.firstResponseAt ? 'Première réponse donnée' : 'En attente de première réponse'}
        </Badge>
      </div>
      <p className="mt-3 text-body">{d.description}</p>
      <div className="mt-4 grid gap-3 text-table sm:grid-cols-4">
        <Info k="Acheteur" v={d.buyer.name} />
        <Info k="Producteur" v={d.producer.name} />
        <Info
          k="Commande"
          v={d.order ? `#${d.order.reference} · ${fcfa(d.order.totalFcfa)}` : '—'}
        />
        <Info k="Suivi par" v={d.assignee?.name ?? 'Personne'} />
      </div>
      {d.adminNote && (
        <p className="mt-3 rounded-ctl bg-page px-3 py-2 text-table">
          Dernière note : {d.adminNote}
        </p>
      )}

      {mode === 'assign' && (
        <div className="mt-4 rounded-card bg-page p-4">
          <p className="text-body font-medium">Confier le dossier</p>
          <p className="mt-1 text-table text-ink-muted">
            Le membre choisi suit le litige jusqu’à sa résolution. L’assignation est journalisée.
          </p>
          <div className="mt-2 max-w-sm">
            {team.error ? (
              <ErrorNote error={team.error} />
            ) : !team.data ? (
              <Loading />
            ) : (
              <Select
                label="Membre de l’équipe"
                value={assignee || d.assignee?.id || ''}
                onChange={setAssignee}
                options={[
                  { value: '', label: 'Choisir…' },
                  ...team.data.items.map((u) => ({
                    value: u.id,
                    label: `${u.name} · ${STAFF_ROLE_LABEL[u.role]}`,
                  })),
                ]}
              />
            )}
          </div>
        </div>
      )}
      {mode === 'info' && (
        <div className="mt-4 rounded-card bg-page p-4">
          <p className="text-body font-medium">Demander un complément</p>
          <div className="mt-2 flex gap-2">
            {(['buyer', 'producer', 'both'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTo(t)}
                className={clsx(
                  'rounded-ctl border px-3 py-1.5 text-table',
                  to === t ? 'border-action bg-surface font-medium' : 'border-line bg-surface',
                )}
              >
                {t === 'buyer' ? 'Acheteur' : t === 'producer' ? 'Producteur' : 'Les deux'}
              </button>
            ))}
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={600}
            placeholder="Ex. : envoyez une photo du bordereau de livraison."
            className="mt-2 min-h-20 w-full rounded-ctl border border-line bg-surface p-2 text-table outline-none focus:border-action"
          />
        </div>
      )}
      {mode === 'mediate' && (
        <div className="mt-4 rounded-card bg-page p-4">
          <p className="text-body font-medium">Message de médiation aux deux parties</p>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={600}
            className="mt-2 min-h-20 w-full rounded-ctl border border-line bg-surface p-2 text-table outline-none focus:border-action"
          />
        </div>
      )}
      {mode === 'resolve' && (
        <div className="mt-4 rounded-card bg-page p-4">
          <p className="text-body font-medium">Proposer une résolution</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {(
              [
                ['refund_full', `Rembourser tout (${fcfa(d.order?.totalFcfa ?? 0)})`],
                ['refund_partial', 'Remboursement partiel'],
                ['rejected', 'Clore sans remboursement'],
              ] as const
            ).map(([v, l]) => (
              <button
                key={v}
                type="button"
                onClick={() => setResolution(v)}
                className={clsx(
                  'rounded-ctl border px-3 py-1.5 text-table',
                  resolution === v
                    ? 'border-action bg-surface font-medium'
                    : 'border-line bg-surface',
                )}
              >
                {l}
              </button>
            ))}
          </div>
          {resolution === 'refund_partial' && (
            <label className="mt-2 flex items-center gap-2 text-table">
              Montant remboursé (FCFA)
              <input
                inputMode="numeric"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))}
                className="h-9 w-40 rounded-ctl border border-line bg-surface px-2 outline-none focus:border-action"
              />
            </label>
          )}
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={600}
            placeholder="Note envoyée aux deux parties (facultatif)"
            className="mt-2 min-h-16 w-full rounded-ctl border border-line bg-surface p-2 text-table outline-none focus:border-action"
          />
          <p className="mt-1 text-[12px] text-ink-muted">
            Le remboursement est débité du solde du producteur. La commande retrouve son statut
            livré.
          </p>
        </div>
      )}

      {!resolved && (
        <div className="mt-5 flex flex-wrap gap-3">
          {mode === 'view' ? (
            <>
              {!d.assignee && (
                <Button onClick={() => run(() => assignDispute(d.id), 'Litige assigné à vous')}>
                  M’assigner le dossier
                </Button>
              )}
              <Button onClick={() => setMode('assign')}>
                {d.assignee ? 'Réassigner' : 'Assigner à…'}
              </Button>
              <Button onClick={() => setMode('info')}>Demander un complément</Button>
              <Button onClick={() => setMode('mediate')}>Médiation</Button>
              <Button variant="primary" className="min-w-56" onClick={() => setMode('resolve')}>
                Proposer une résolution
              </Button>
            </>
          ) : (
            <>
              <Button onClick={() => setMode('view')}>Annuler</Button>
              {mode === 'assign' && (
                <Button
                  variant="primary"
                  disabled={
                    !(assignee || d.assignee?.id) || (assignee || d.assignee?.id) === d.assignee?.id
                  }
                  onClick={() => {
                    const name = team.data?.items.find((u) => u.id === assignee)?.name ?? '';
                    run(() => assignDispute(d.id, assignee), `Dossier confié à ${name}`);
                  }}
                >
                  Assigner
                </Button>
              )}
              {mode === 'info' && (
                <Button
                  variant="primary"
                  disabled={text.trim().length < 5}
                  onClick={() =>
                    run(() => requestDisputeInfo(d.id, to, text.trim()), 'Complément demandé')
                  }
                >
                  Envoyer la demande
                </Button>
              )}
              {mode === 'mediate' && (
                <Button
                  variant="primary"
                  disabled={text.trim().length < 5}
                  onClick={() =>
                    run(() => mediateDispute(d.id, text.trim()), 'Message de médiation envoyé')
                  }
                >
                  Envoyer
                </Button>
              )}
              {mode === 'resolve' && (
                <Button
                  variant="primary"
                  onClick={() =>
                    run(
                      () =>
                        resolveDispute(
                          d.id,
                          resolution,
                          resolution === 'refund_partial' ? Number(amount || 0) : undefined,
                          text.trim() || undefined,
                        ),
                      'Litige résolu : les deux parties sont notifiées',
                    )
                  }
                >
                  Confirmer la résolution
                </Button>
              )}
            </>
          )}
        </div>
      )}
    </Card>
  );
}
function Info({ k, v }: { k: string; v: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[12px] text-ink-muted">{k}</p>
      <p className="truncate font-medium">{v}</p>
    </div>
  );
}
