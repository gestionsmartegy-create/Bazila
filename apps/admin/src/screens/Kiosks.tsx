import { toE164Senegal } from '@bazila/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { SenegalMap } from '../ui/SenegalMap';
import { ApiError } from '../lib/api';
import {
  activateKiosk,
  createKiosk,
  getKiosks,
  setKioskCheck,
  setKioskNinea,
  watchKiosk,
  type KioskStatus,
  type NetworkKiosk,
} from '../lib/admin-api';
import { useCan } from '../lib/auth';
import { REGIONS, regionLabel } from './labels';
import { ago, num } from '../lib/format';
import {
  Badge,
  Banner,
  Button,
  Card,
  CardTitle,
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

const STATUS: Record<KioskStatus, { label: string; tone: BadgeTone }> = {
  a_valider: { label: 'À valider', tone: 'amber' },
  en_audit: { label: 'En audit', tone: 'lavender' },
  actif: { label: 'Actif', tone: 'green' },
  sous_surveillance: { label: 'Surveillance', tone: 'coral' },
};
const STEPS = [
  ['1 · Pré-dossier', 'Exploitant, contrat, zone'],
  ['2 · Audit terrain', 'Adresse, photos, équipements'],
  ['3 · Test encaissement', 'Wallet, commission, reçu'],
  ['4 · Activation', 'Accord final et traçabilité'],
] as const;

const PIN_COLOR: Record<KioskStatus, string> = {
  actif: '#00853F',
  en_audit: '#737373',
  a_valider: '#FDEF42',
  sous_surveillance: '#E31B23',
};

/** US-WEB-008 · Kiosques BAZILA (A10) et activation (A11). */
export function Kiosks() {
  const [tab, setTab] = useState<KioskStatus>('a_valider');
  const [q, setQ] = useState('');
  const [region, setRegion] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const r = useQuery({
    queryKey: ['kiosks', tab, q, region],
    queryFn: () => getKiosks(tab, q || undefined, region || undefined),
    placeholderData: (prev) => prev,
  });
  const d = r.data;
  // À l'ouverture, on montre le premier onglet qui contient des kiosques (et non une liste vide).
  const [picked, setPicked] = useState(false);
  useEffect(() => {
    if (picked || !d) return;
    setPicked(true);
    if (d.counts[tab] === 0) {
      const first = (['a_valider', 'en_audit', 'sous_surveillance', 'actif'] as const).find(
        (s) => d.counts[s] > 0,
      );
      if (first) setTab(first);
    }
  }, [d, picked, tab]);
  const found = d?.items.find((k) => k.id === open);
  // Un contrôle validé fait changer le kiosque d'onglet (À valider → En audit…) : on garde la fenêtre
  // ouverte en suivant le kiosque dans son nouvel onglet au lieu de la fermer.
  const [last, setLast] = useState<typeof found>(undefined);
  useEffect(() => {
    if (found) setLast(found);
    else if (open && d && last?.id === open) {
      void getKiosks(undefined, last.name).then((all) => {
        const k = all.items.find((x) => x.id === open);
        if (k && k.status !== tab) setTab(k.status);
        else if (!k) setOpen(null);
      });
    }
  }, [found, open, d]); // eslint-disable-line react-hooks/exhaustive-deps
  const selected = found ?? (open && last?.id === open ? last : undefined);
  return (
    <>
      <PageHeader
        eyebrow="A10 · Réseau physique"
        title="Kiosques BAZILA"
        subtitle="Validez, supervisez et sécurisez chaque point de vente du réseau."
      />
      <Banner
        tone="forest"
        title="Quatre étapes avant le premier encaissement"
        action={
          <Button variant="light" className="w-48" onClick={() => setCreating(true)}>
            Créer un dossier
          </Button>
        }
      >
        Identité et contrat, adresse et photos terrain, test de paiement, puis activation par un
        responsable habilité.
      </Banner>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {STEPS.map(([t, s]) => (
          <div key={t} className="rounded-card border border-line bg-surface p-4">
            <p className="font-medium">{t}</p>
            <p className="mt-2 text-table">{s}</p>
          </div>
        ))}
      </div>
      {r.error ? <ErrorNote error={r.error} /> : null}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Kpi
          tone="amber"
          value={d ? num(d.counts.a_valider) : '—'}
          label="Dossiers à valider"
          hint="Ouvrir"
          onClick={() => setTab('a_valider')}
        />
        <Kpi
          tone="lavender"
          value={d ? num(d.counts.en_audit) : '—'}
          label="Audit terrain en cours"
          hint="Suivre"
          onClick={() => setTab('en_audit')}
        />
        <Kpi
          tone="coral"
          value={d ? num(d.counts.sous_surveillance) : '—'}
          label="Sous surveillance"
          hint="Traiter"
          onClick={() => setTab('sous_surveillance')}
        />
        <Kpi
          tone="green"
          value={d ? num(d.counts.actif) : '—'}
          label="Kiosques actifs"
          hint="Voir"
          onClick={() => setTab('actif')}
        />
      </div>
      {d && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[1.4fr_1fr]">
          <Card>
            <CardTitle>Couverture opérationnelle</CardTitle>
            <div className="px-5 pt-3">
              <SenegalMap
                pins={(d.map ?? []).map((k) => ({
                  id: k.id,
                  lat: k.lat,
                  lng: k.lng,
                  label: k.name,
                  detail: `${[k.commune, k.region].filter(Boolean).join(', ')} · ${STATUS[k.status].label}`,
                  color: PIN_COLOR[k.status],
                }))}
                onSelect={(id) => {
                  const k = d.map?.find((x) => x.id === id);
                  if (k) {
                    setTab(k.status);
                    setOpen(id);
                  }
                }}
              />
              <div className="mt-2 flex flex-wrap gap-3 text-table text-ink-muted">
                {(Object.keys(PIN_COLOR) as KioskStatus[]).map((s) => (
                  <span key={s} className="inline-flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ background: PIN_COLOR[s] }}
                    />
                    {STATUS[s].label}
                  </span>
                ))}
              </div>
            </div>
            {/* Les 14 régions : un clic filtre la liste des kiosques */}
            <div className="grid grid-cols-2 gap-1 p-5 pt-4 text-body sm:grid-cols-3">
              {d.coverage.map((c) => (
                <button
                  key={c.region}
                  type="button"
                  aria-pressed={region === c.region}
                  onClick={() => setRegion(region === c.region ? '' : c.region)}
                  className={`flex items-baseline justify-between gap-2 rounded-ctl px-2 py-1.5 text-left transition-colors ${
                    region === c.region ? 'bg-line-soft font-medium' : 'hover:bg-line-soft'
                  } ${c.total === 0 ? 'text-ink-faint' : ''}`}
                >
                  <span className="truncate">{c.region}</span>
                  <span className="shrink-0 font-mono text-[12px] tabular-nums text-ink-muted">
                    {c.active}
                    {c.total > c.active ? `/${c.total}` : ''}
                  </span>
                </button>
              ))}
            </div>
          </Card>
          <Card>
            <CardTitle>À contrôler maintenant</CardTitle>
            <ul className="flex flex-col gap-1 p-5 text-body">
              {d.blockers.length === 0 && (
                <li className="text-ink-muted">Aucun blocage d’ouverture.</li>
              )}
              {d.blockers.map((b, i) => (
                <li key={i}>
                  <button
                    type="button"
                    className="text-left hover:underline"
                    onClick={() => setOpen(b.kioskId)}
                  >
                    {b.label} · {b.detail}
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
      <Tabs
        label="État des kiosques"
        value={tab}
        onChange={setTab}
        items={(Object.keys(STATUS) as KioskStatus[]).map((s) => ({
          value: s,
          label: STATUS[s].label,
          count: d?.counts[s],
        }))}
      />
      <div className="flex flex-wrap items-end gap-3">
        <SearchField
          label="Rechercher un kiosque"
          placeholder="Nom, région ou commune"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {region && (
          <Button onClick={() => setRegion('')}>Région : {region} · retirer le filtre</Button>
        )}
      </div>
      {!d ? (
        <Loading />
      ) : d.items.length === 0 ? (
        <Empty title="Aucun kiosque dans cette vue" />
      ) : (
        <Table
          head={[
            'Kiosque',
            'Région',
            'Exploitant',
            'Contrôle actuel',
            'État',
            'Mise à jour',
            'Action',
          ]}
        >
          {d.items.map((k) => (
            <tr key={k.id}>
              <td className="font-medium">{k.name}</td>
              <td>{regionLabel(k.region)}</td>
              <td>{k.operator?.name ?? '—'}</td>
              <td className="max-w-[220px]">{k.currentControl}</td>
              <td>
                <Badge tone={STATUS[k.status].tone}>{STATUS[k.status].label}</Badge>
              </td>
              <td>{ago(k.updatedAt)}</td>
              <td>
                <Button size="sm" onClick={() => setOpen(k.id)}>
                  Examiner
                </Button>
              </td>
            </tr>
          ))}
        </Table>
      )}
      {selected && <Decision k={selected} onClose={() => setOpen(null)} />}
      {creating && (
        <CreateKiosk
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            setTab('a_valider');
            setOpen(id);
          }}
        />
      )}
    </>
  );
}

/** A11 · Décision d'ouverture : les contrôles, puis « Valider et activer » (refusé par le serveur s'il manque une preuve). */
function Decision({ k, onClose }: { k: NetworkKiosk; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const can = useCan();
  const [note, setNote] = useState<Record<string, string>>({});
  const refresh = () => qc.invalidateQueries({ queryKey: ['kiosks'] });
  const check = useMutation({
    mutationFn: (v: { step: string; state: string }) =>
      setKioskCheck(k.id, v.step, v.state, note[v.step]?.trim() || undefined),
    onSuccess: async () => {
      toast('Contrôle enregistré');
      await refresh();
    },
    onError: () => toast('Le contrôle n’a pas été enregistré.', 'err'),
  });
  const activate = useMutation({
    mutationFn: () => activateKiosk(k.id),
    onSuccess: async () => {
      toast(`${k.name} est activé : suivi renforcé pendant 30 jours.`);
      await refresh();
      onClose();
    },
    onError: (e) =>
      toast(
        e instanceof ApiError && e.body?.error === 'blocked'
          ? 'Activation refusée : un contrôle bloquant n’est pas validé.'
          : e instanceof ApiError && e.body?.error === 'ninea_missing'
            ? 'Activation refusée : le NINEA de l’exploitant est requis.'
            : 'L’activation a échoué.',
        'err',
      ),
  });
  const watch = useMutation({
    mutationFn: (on: boolean) => watchKiosk(k.id, on, on ? 'Contrôle de suivi demandé' : undefined),
    onSuccess: async () => {
      toast('État du kiosque mis à jour');
      await refresh();
      onClose();
    },
  });
  const [ninea, setNinea] = useState(k.ninea ?? '');
  const saveNinea = useMutation({
    mutationFn: () => setKioskNinea(k.id, ninea),
    onSuccess: async () => {
      toast('NINEA enregistré');
      await refresh();
    },
    onError: () =>
      toast('NINEA invalide : 7 à 9 chiffres, puis le code fiscal (ex. 0012345 2G3)', 'err'),
  });
  const editable = k.status !== 'actif' && k.status !== 'sous_surveillance';
  return (
    <Modal
      width="max-w-2xl"
      eyebrow={
        k.status === 'actif' || k.status === 'sous_surveillance'
          ? 'Kiosque du réseau'
          : 'Décision d’ouverture'
      }
      title={editable ? `Valider ${k.name} ?` : k.name}
      onClose={onClose}
      footer={
        editable ? (
          can('kiosks.activate') ? (
            <Button
              variant="primary"
              className="min-w-56"
              disabled={!k.canActivate || activate.isPending}
              onClick={() => activate.mutate()}
            >
              Valider et activer
            </Button>
          ) : (
            <p className="text-table text-ink-muted">
              L’activation est réservée aux administrateurs habilités.
            </p>
          )
        ) : can('kiosks.activate') ? (
          <Button onClick={() => watch.mutate(k.status === 'actif')}>
            {k.status === 'actif' ? 'Mettre sous surveillance' : 'Lever la surveillance'}
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 pb-2 text-body">
        <p>
          {editable
            ? 'L’activation ouvre le point de vente aux transactions. Les éléments critiques doivent être confirmés avant la décision.'
            : `${k.address} · ${regionLabel(k.region)}`}
        </p>
        <section className="rounded-card border border-line p-4">
          <div className="flex items-center gap-3">
            <p className="flex-1 font-medium">NINEA de l’exploitant</p>
            <Badge tone={k.ninea ? 'green' : 'amber'}>{k.ninea ? 'Renseigné' : 'Exigé'}</Badge>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              aria-label="NINEA"
              placeholder="0012345 2G3"
              value={ninea}
              onChange={(e) => setNinea(e.target.value.toUpperCase())}
              className="h-8 min-w-0 flex-1 rounded-ctl border border-line px-2 font-mono text-table outline-none focus:border-action"
            />
            <Button
              size="sm"
              disabled={!ninea.trim() || ninea === k.ninea || saveNinea.isPending}
              onClick={() => saveNinea.mutate()}
            >
              Enregistrer
            </Button>
          </div>
        </section>
        {k.checks.map((c) => (
          <section key={c.step} className="rounded-card border border-line p-4">
            <div className="flex items-center gap-3">
              <p className="flex-1 font-medium">{c.label}</p>
              <Badge
                tone={c.state === 'ok' ? 'green' : c.state === 'en_cours' ? 'lavender' : 'amber'}
              >
                {c.state === 'ok' ? 'Validé' : c.state === 'en_cours' ? 'En cours' : 'Manquant'}
              </Badge>
            </div>
            {c.note && <p className="mt-1 text-table text-ink-muted">{c.note}</p>}
            {editable && c.step !== 'activation' && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  aria-label={`Note : ${c.label}`}
                  placeholder="Note (facultatif)"
                  value={note[c.step] ?? ''}
                  onChange={(e) => setNote({ ...note, [c.step]: e.target.value })}
                  className="h-8 min-w-0 flex-1 rounded-ctl border border-line px-2 text-table outline-none focus:border-action"
                />
                <Button size="sm" onClick={() => check.mutate({ step: c.step, state: 'manquant' })}>
                  Manquant
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => check.mutate({ step: c.step, state: 'ok' })}
                >
                  Valider
                </Button>
              </div>
            )}
          </section>
        ))}
        {k.followUpUntil && (
          <p className="text-table text-ink-muted">
            Suivi renforcé jusqu’au {new Date(k.followUpUntil).toLocaleDateString('fr-FR')} : visite
            et rapport contrôlés.
          </p>
        )}
      </div>
    </Modal>
  );
}

/** Formulaire minimal de dossier (non conçu dans les maquettes : à valider en revue). */
function CreateKiosk({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const toast = useToast();
  const qc = useQueryClient();
  const [f, setF] = useState({
    name: '',
    address: '',
    region: 'Dakar',
    commune: '',
    operator: '',
    ninea: '',
  });
  const m = useMutation({
    mutationFn: () =>
      createKiosk({
        name: f.name.trim(),
        address: f.address.trim(),
        region: f.region,
        ...(f.commune.trim() ? { commune: f.commune.trim() } : {}),
        ...(f.operator.trim() ? { operatorPhone: toE164Senegal(f.operator) } : {}),
        ...(f.ninea.trim() ? { ninea: f.ninea.trim() } : {}),
      }),
    onSuccess: async (k) => {
      toast('Dossier créé : à valider');
      await qc.invalidateQueries({ queryKey: ['kiosks'] });
      onCreated(k.id);
    },
    onError: (e) =>
      toast(
        e instanceof ApiError && e.body?.error === 'operator_not_found'
          ? 'Aucun compte BAZILA pour ce numéro d’exploitant.'
          : 'Le dossier n’a pas été créé.',
        'err',
      ),
  });
  const field = (k: keyof typeof f, label: string, placeholder = '') => (
    <label className="flex flex-col gap-1 text-table">
      {label}
      <input
        value={f[k]}
        placeholder={placeholder}
        onChange={(e) => setF({ ...f, [k]: e.target.value })}
        className="h-10 rounded-ctl border border-line px-3 text-body outline-none focus:border-action"
      />
    </label>
  );
  return (
    <Modal
      width="max-w-lg"
      eyebrow="Pré-dossier"
      title="Créer un dossier de kiosque"
      onClose={onClose}
      footer={
        <Button
          variant="primary"
          disabled={f.name.trim().length < 2 || f.address.trim().length < 3 || m.isPending}
          onClick={() => m.mutate()}
        >
          Créer le dossier
        </Button>
      }
    >
      <div className="flex flex-col gap-3 pb-2">
        {field('name', 'Nom du kiosque', 'Kiosque Grand-Yoff')}
        {field('address', 'Adresse', 'Rue, repère')}
        <label className="flex flex-col gap-1 text-table">
          Région
          <select
            value={f.region}
            onChange={(e) => setF({ ...f, region: e.target.value })}
            className="h-10 rounded-ctl border border-line px-3 text-body"
          >
            {REGIONS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        {field('commune', 'Commune (facultatif)')}
        {field('operator', 'Téléphone de l’exploitant (compte BAZILA)', '77 123 45 67')}
        {field('ninea', 'NINEA de l’exploitant (exigé avant l’activation)', '0012345 2G3')}
      </div>
    </Modal>
  );
}
