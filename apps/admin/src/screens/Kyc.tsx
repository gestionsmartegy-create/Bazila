import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import clsx from 'clsx';
import { useEffect, useState } from 'react';
import { ApiError, protectedImage } from '../lib/api';
import {
  approveKyc,
  getKycDetail,
  getKycQueue,
  getKycReview,
  rejectKyc,
  requestKycInfo,
  type KycRow,
} from '../lib/admin-api';
import { useCan } from '../lib/auth';
import { ago, dateTime, downloadCsv, num } from '../lib/format';
import {
  Badge,
  Banner,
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
} from '../ui';
import { ACTION_LABEL, DOC_LABEL, KYC_STATUS, PROFILE_LABEL, RISK } from './labels';

type Tab = 'tous' | 'a_verifier' | 'risque' | 'valides';
type Profile = '' | 'producteur' | 'acheteur' | 'franchise';

/** US-WEB-004 · Validation KYC (A03) et dossier (A04). */
export function Kyc() {
  const search = useSearch({ from: '/shell/kyc' });
  const navigate = useNavigate({ from: '/kyc' });
  const tab: Tab = search.onglet ?? 'a_verifier';
  const [profile, setProfile] = useState<Profile>('');
  const [q, setQ] = useState('');
  const queue = useQuery({
    queryKey: ['kyc', tab, profile, q],
    queryFn: () => getKycQueue(tab, profile || undefined, q || undefined),
  });
  const d = queue.data;
  const open = (userId: string) => void navigate({ search: (s) => ({ ...s, dossier: userId }) });

  const exportCsv = (rows: KycRow[]) =>
    downloadCsv(`kyc-${new Date().toISOString().slice(0, 10)}.csv`, [
      ['Dossier', 'Nom', 'Profil', 'Lieu', 'Soumis', 'Pièces', 'Risque', 'État'],
      ...rows.map((r) => [
        r.reference,
        r.name,
        PROFILE_LABEL[r.profile] ?? r.profile,
        r.place,
        r.submittedAt,
        `${r.docsReceived}/${r.docsExpected}`,
        RISK[r.risk].label,
        KYC_STATUS[r.status].label,
      ]),
    ]);

  return (
    <>
      <PageHeader
        eyebrow="A03 · Conformité"
        title="Validation KYC"
        subtitle="Contrôlez les dossiers avant d’autoriser les opérations sensibles."
      />
      <Banner tone="lavender" title="Décision assistée, jamais automatique.">
        Chaque validation est tracée ; les pièces, contrôles et incohérences restent consultables
        avant toute décision.
        {d?.dualControl &&
          ' Les dossiers à risque élevé exigent un second contrôle par un autre membre de l’équipe.'}
      </Banner>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {(
          [
            ['', 'Tous les profils', 'Dossiers disponibles', 'green', d?.counts.all],
            ['producteur', 'Producteur', 'Identité et exploitation', 'green', d?.counts.producteur],
            [
              'acheteur',
              'Acheteur',
              'Particulier ou professionnel',
              'lavender',
              d?.counts.acheteur,
            ],
            ['franchise', 'Franchisé', 'Identité et kiosque', 'amber', d?.counts.franchise],
          ] as const
        ).map(([p, label, hint, tone, n]) => (
          <Kpi
            key={label}
            tone={tone}
            value={n === undefined ? '—' : num(n)}
            label={label}
            hint={profile !== '' && profile === p ? `${hint} · filtre actif` : hint}
            onClick={() => setProfile(profile === p ? '' : p)}
          />
        ))}
      </div>
      <Tabs
        label="État des dossiers"
        value={tab}
        onChange={(v) => void navigate({ search: (s) => ({ ...s, onglet: v }) })}
        items={[
          { value: 'tous', label: 'Tous' },
          { value: 'a_verifier', label: 'À vérifier', count: d?.counts.all },
          { value: 'risque', label: 'Risque élevé', count: d?.counts.highRisk },
          { value: 'valides', label: 'Validés' },
        ]}
      />
      <div className="flex flex-wrap items-end gap-3">
        <SearchField
          label="Rechercher un dossier KYC"
          placeholder="Nom ou référence KYC"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Button
          className="w-32"
          disabled={!d?.items.length}
          onClick={() => d && exportCsv(d.items)}
        >
          Exporter
        </Button>
      </div>

      {queue.error ? <ErrorNote error={queue.error} /> : null}
      {!d ? (
        <Loading />
      ) : d.items.length === 0 ? (
        <Empty title="Aucun dossier dans cette vue.">
          Les nouveaux dossiers apparaissent ici dès leur soumission.
        </Empty>
      ) : (
        <Table
          head={['Dossier', 'Type utilisateur', 'Soumis', 'Pièces', 'Risque', 'État', 'Action']}
        >
          {d.items.map((r) => (
            <tr
              key={r.userId}
              className="cursor-pointer hover:bg-page"
              onClick={() => open(r.userId)}
            >
              <td>
                <p className="font-medium">{r.name}</p>
                <p className="text-ink-muted">
                  {r.reference}
                  {r.place ? ` · ${r.place}` : ''}
                </p>
              </td>
              <td>{PROFILE_LABEL[r.profile]}</td>
              <td>{ago(r.submittedAt).replace('Il y a ', '')}</td>
              <td>
                {r.docsReceived} reçue{r.docsReceived > 1 ? 's' : ''}
                {r.docsReceived < r.docsExpected ? ` / ${r.docsExpected}` : ''}
              </td>
              <td>
                <span title={r.riskReasons.join(' · ') || 'Aucun signal'}>
                  <Badge tone={RISK[r.risk].tone}>{RISK[r.risk].label}</Badge>
                </span>
              </td>
              <td>
                <Badge tone={KYC_STATUS[r.status].tone}>{KYC_STATUS[r.status].label}</Badge>
              </td>
              <td>
                <button
                  type="button"
                  className="font-medium text-action hover:underline"
                  onClick={(e) => {
                    e.stopPropagation();
                    open(r.userId);
                  }}
                >
                  Ouvrir
                </button>
              </td>
            </tr>
          ))}
        </Table>
      )}
      {d && (
        <p className="text-table">
          {d.items.length} dossier{d.items.length > 1 ? 's' : ''} affiché
          {d.items.length > 1 ? 's' : ''} · cliquez une ligne pour ouvrir le dossier complet
        </p>
      )}
      {search.dossier && (
        <KycModal
          userId={search.dossier}
          onClose={() => void navigate({ search: (s) => ({ ...s, dossier: undefined }) })}
        />
      )}
    </>
  );
}

type Mode = 'view' | 'reject' | 'info';

function KycModal({ userId, onClose }: { userId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const can = useCan();
  const detail = useQuery({
    queryKey: ['kyc-detail', userId],
    queryFn: () => getKycDetail(userId),
  });
  const review = useQuery({
    queryKey: ['kyc-review', userId],
    queryFn: () => getKycReview(userId),
  });
  const [docId, setDocId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(false);
  const [mode, setMode] = useState<Mode>('view');
  const [reason, setReason] = useState('illisible');
  const [details, setDetails] = useState('');
  const [doc, setDoc] = useState('selfie');
  const [message, setMessage] = useState('');
  const d = detail.data;
  const r = review.data;
  const current = d?.documents.find((x) => x.id === docId) ?? d?.documents[0];
  const [img, setImg] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);
  useEffect(() => {
    if (!current) return;
    let url: string | null = null;
    setImg(null);
    setImgError(false);
    protectedImage(current.url)
      .then((u) => {
        url = u;
        setImg(u);
      })
      .catch(() => setImgError(true));
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [current]);
  const received = r
    ? r.expectedDocs.filter((t) => d?.documents.some((x) => x.type === t)).length
    : 0;

  const done = async (msg: string) => {
    toast(msg);
    await qc.invalidateQueries({ queryKey: ['kyc'] });
    await qc.invalidateQueries({ queryKey: ['inbox'] });
    await qc.invalidateQueries({ queryKey: ['kyc-review', userId] });
    await qc.invalidateQueries({ queryKey: ['kyc-detail', userId] });
  };
  const fail = (e: unknown) => {
    const code = e instanceof ApiError ? e.body?.error : null;
    toast(
      code === 'same_approver'
        ? 'Le second contrôle doit être fait par un autre membre de l’équipe.'
        : code === 'not_pending'
          ? 'Ce dossier n’est plus en attente.'
          : 'La décision n’a pas été enregistrée.',
      'err',
    );
  };
  const approve = useMutation({
    mutationFn: () => approveKyc(userId),
    onSuccess: async (res) => {
      await done(
        res.secondReview
          ? 'Première validation enregistrée : un autre membre de l’équipe doit confirmer.'
          : 'Dossier validé : retraits débloqués, profil « Vérifié ».',
      );
      if (!res.secondReview) onClose();
    },
    onError: fail,
  });
  const reject = useMutation({
    mutationFn: () => rejectKyc(userId, reason, details.trim() || undefined),
    onSuccess: async () => {
      await done('Dossier refusé : le motif est envoyé à l’utilisateur.');
      onClose();
    },
    onError: fail,
  });
  const info = useMutation({
    mutationFn: () => requestKycInfo(userId, doc, message.trim()),
    onSuccess: async () => {
      await done('Complément demandé : l’utilisateur est prévenu.');
      onClose();
    },
    onError: fail,
  });

  const pending = d?.user.kycStatus === 'pending';
  const waitingSecond = Boolean(r?.firstApproval);
  return (
    <Modal
      width="max-w-5xl"
      onClose={onClose}
      eyebrow={`Dossier KYC · ${r?.reference ?? ''}`}
      title={d?.user.name ?? 'Dossier'}
      footer={
        pending && can('kyc.decide') ? (
          mode === 'view' ? (
            <>
              <Button onClick={() => setMode('info')}>Demander un complément</Button>
              <Button onClick={() => setMode('reject')}>Refuser</Button>
              <Button
                variant="primary"
                className="min-w-56"
                disabled={approve.isPending}
                onClick={() => approve.mutate()}
              >
                {waitingSecond
                  ? 'Confirmer (second contrôle)'
                  : r?.dualControl
                    ? 'Valider (1ʳᵉ validation)'
                    : 'Valider le dossier'}
              </Button>
            </>
          ) : mode === 'reject' ? (
            <>
              <Button onClick={() => setMode('view')}>Retour</Button>
              <Button variant="danger" disabled={reject.isPending} onClick={() => reject.mutate()}>
                Confirmer le refus
              </Button>
            </>
          ) : (
            <>
              <Button onClick={() => setMode('view')}>Retour</Button>
              <Button
                variant="primary"
                disabled={message.trim().length < 5 || info.isPending}
                onClick={() => info.mutate()}
              >
                Envoyer la demande
              </Button>
            </>
          )
        ) : undefined
      }
    >
      {detail.error ? (
        <ErrorNote error={detail.error} />
      ) : !d || !r ? (
        <Loading />
      ) : (
        <div className="flex flex-col gap-4 pb-2 text-body">
          <p>
            {PROFILE_LABEL[r.profile]} ·{' '}
            {[d.user.commune, d.user.region].filter(Boolean).join(', ') || 'Lieu non renseigné'} ·
            Risque {RISK[r.risk.level].label.toLowerCase()}
          </p>
          <div className="overflow-x-auto rounded-card border border-line">
            <table className="w-full text-table">
              <thead>
                <tr className="bg-action-soft text-left">
                  {['Statut', 'Soumis', 'Pièces', 'Décision requise'].map((h) => (
                    <th key={h} className="px-3 py-2 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="px-3 py-3">
                    <Badge
                      tone={
                        pending
                          ? waitingSecond
                            ? 'lavender'
                            : 'amber'
                          : d.user.kycStatus === 'approved'
                            ? 'green'
                            : 'coral'
                      }
                    >
                      {pending
                        ? waitingSecond
                          ? 'Second contrôle'
                          : 'À vérifier'
                        : d.user.kycStatus === 'approved'
                          ? 'Validé'
                          : 'Refusé'}
                    </Badge>
                  </td>
                  <td className="px-3 py-3">
                    {d.user.kycSubmittedAt ? ago(d.user.kycSubmittedAt) : '—'}
                  </td>
                  <td className="px-3 py-3">
                    {received} / {r.expectedDocs.length} reçue{received > 1 ? 's' : ''}
                  </td>
                  <td className="px-3 py-3">{pending ? 'Oui' : 'Non'}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {waitingSecond && r.firstApproval && (
            <p className="rounded-ctl bg-lavender px-4 py-3 text-lavender-ink">
              Première validation par {r.firstApproval.name} le {dateTime(r.firstApproval.at)}. Un
              autre membre de l’équipe confirme.
            </p>
          )}

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[1.4fr_1fr]">
            <section className="rounded-card border border-line p-4">
              <h3 className="text-h2">Contrôle documentaire</h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-[200px_1fr]">
                <div className="flex flex-col gap-2">
                  {r.expectedDocs.map((t, i) => {
                    const x = d.documents.find((doc2) => doc2.type === t);
                    return (
                      <button
                        key={t}
                        type="button"
                        disabled={!x}
                        onClick={() => x && setDocId(x.id)}
                        className={clsx(
                          'rounded-ctl border px-3 py-2 text-left',
                          current?.type === t ? 'border-action bg-action-soft' : 'border-line',
                          !x && 'opacity-60',
                        )}
                      >
                        <p className="text-table font-semibold">
                          {i + 1} · {DOC_LABEL[t] ?? t}
                        </p>
                        <p className="text-[12px] text-ink-muted">{x ? 'Reçue' : 'Manquante'}</p>
                      </button>
                    );
                  })}
                  <Button size="sm" disabled={!img} onClick={() => setZoom(true)}>
                    Agrandir la pièce
                  </Button>
                </div>
                <div className="grid min-h-[260px] place-items-center overflow-hidden rounded-ctl border border-line bg-page">
                  {img ? (
                    <img
                      src={img}
                      alt={current ? (DOC_LABEL[current.type] ?? current.type) : ''}
                      className="max-h-[320px] object-contain"
                    />
                  ) : (
                    <p className="px-4 text-center text-table text-ink-muted">
                      {!d.documents.length
                        ? 'Aucune pièce reçue.'
                        : imgError
                          ? 'Fichier de la pièce indisponible sur le stockage.'
                          : 'Chargement de la pièce…'}
                    </p>
                  )}
                </div>
              </div>
            </section>
            <section className="rounded-card border border-line p-4">
              <h3 className="text-h2">Éléments à confirmer</h3>
              <ul className="mt-2 list-disc pl-5 text-table">
                <li>Nom et date cohérents entre les pièces</li>
                <li>Document non expiré et image lisible</li>
                <li>Le selfie correspond à la pièce</li>
                <li>Coordonnées et zone d’activité cohérentes</li>
              </ul>
              <h3 className="mt-4 text-h2">Signaux de risque</h3>
              <ul className="mt-2 text-table">
                {r.risk.reasons.length === 0 ? (
                  <li className="text-ink-muted">Aucun signal.</li>
                ) : (
                  r.risk.reasons.map((x) => <li key={x}>• {x}</li>)
                )}
              </ul>
              <h3 className="mt-4 text-h2">Chronologie du dossier</h3>
              <ul className="mt-2 flex flex-col gap-1 text-table">
                {[
                  ...(d.user.kycSubmittedAt
                    ? [{ id: 'submitted', at: d.user.kycSubmittedAt, label: 'Pièces soumises' }]
                    : []),
                  ...d.history.map((h) => ({
                    id: h.id,
                    at: h.createdAt,
                    label: ACTION_LABEL[h.action] ?? h.action,
                  })),
                ]
                  .sort((a, b) => a.at.localeCompare(b.at))
                  .map((e) => (
                    <li key={e.id}>
                      {dateTime(e.at)} · {e.label}
                    </li>
                  ))}
                {pending && <li className="text-ink-muted">Décision humaine attendue</li>}
              </ul>
            </section>
          </div>

          {mode === 'reject' && (
            <section className="rounded-card border border-coral-ink/30 bg-coral/40 p-4">
              <h3 className="text-h2">Motif du refus</h3>
              <div className="mt-3 flex flex-wrap gap-2">
                {d.reasons.map((x) => (
                  <button
                    key={x.code}
                    type="button"
                    onClick={() => setReason(x.code)}
                    className={clsx(
                      'rounded-ctl border px-3 py-2 text-table',
                      reason === x.code
                        ? 'border-coral-ink bg-surface font-semibold'
                        : 'border-line bg-surface',
                    )}
                  >
                    {x.label}
                  </button>
                ))}
              </div>
              <label className="mt-3 flex flex-col gap-1 text-table">
                Précision envoyée à l’utilisateur (facultatif)
                <textarea
                  maxLength={300}
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  className="min-h-20 rounded-ctl border border-line p-2 outline-none focus:border-action"
                />
              </label>
            </section>
          )}
          {mode === 'info' && (
            <section className="rounded-card border border-line bg-amber/50 p-4">
              <h3 className="text-h2">Demander un complément</h3>
              <label className="mt-3 flex flex-col gap-1 text-table">
                Pièce attendue
                <select
                  value={doc}
                  onChange={(e) => setDoc(e.target.value)}
                  className="h-10 rounded-ctl border border-line bg-surface px-2"
                >
                  {[...r.expectedDocs, 'autre'].map((t) => (
                    <option key={t} value={t}>
                      {DOC_LABEL[t] ?? 'Pièce complémentaire'}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mt-3 flex flex-col gap-1 text-table">
                Message à l’utilisateur
                <textarea
                  maxLength={300}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Ex. : le selfie est flou, reprenez-le en pleine lumière."
                  className="min-h-20 rounded-ctl border border-line bg-surface p-2 outline-none focus:border-action"
                />
              </label>
            </section>
          )}
        </div>
      )}
      {zoom && img && (
        <div
          className="fixed inset-0 z-[70] grid place-items-center bg-night/80 p-6"
          onClick={() => setZoom(false)}
          role="presentation"
        >
          <img
            src={img}
            alt="Pièce agrandie"
            className="max-h-full max-w-full cursor-zoom-out rounded-ctl bg-white object-contain"
          />
        </div>
      )}
    </Modal>
  );
}
