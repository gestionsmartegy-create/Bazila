import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  getStocks,
  setStockRules,
  type NetworkStock,
  type StockAlertKind,
  type StockLineDto,
} from '../lib/admin-api';
import { useCan } from '../lib/auth';
import { ago, downloadCsv, num } from '../lib/format';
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
  SearchField,
  Select,
  Table,
  useToast,
  type BadgeTone,
} from '../ui';
import { CATEGORY_LABEL, REGIONS, regionLabel } from './labels';

const ALERT: Record<StockAlertKind, { label: string; tone: BadgeTone }> = {
  out: { label: 'Rupture', tone: 'coral' },
  overdue: { label: 'Lot non écoulé', tone: 'coral' },
  below_min: { label: 'Sous le seuil', tone: 'amber' },
  sell_soon: { label: 'À écouler', tone: 'amber' },
};
const dayFmt = (iso: string) =>
  new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

/** Stocks du réseau : disponibilité par kiosque, ruptures, seuils minimum et périssables. */
export function Stocks() {
  const [kioskId, setKioskId] = useState('');
  const [region, setRegion] = useState('');
  const [q, setQ] = useState('');
  const query = useQuery({
    queryKey: ['stocks', kioskId, region, q],
    queryFn: () => getStocks({ kioskId, region, q }),
    placeholderData: (prev) => prev,
  });
  const d = query.data;
  const selected = kioskId ? d?.kiosks.find((k) => k.id === kioskId) : undefined;

  const exportCsv = () =>
    d &&
    downloadCsv('stocks-kiosques.csv', [
      [
        'Kiosque',
        'Région',
        'Produit',
        'Stock (kg)',
        'Seuil (kg)',
        'Capacité (kg)',
        'Récolte',
        'À écouler avant',
      ],
      ...d.kiosks.flatMap((k) =>
        k.lines.map((l) => [
          k.name,
          k.region,
          l.productName,
          l.stockKg,
          l.minKg,
          l.capacityKg,
          l.harvestedAt?.slice(0, 10) ?? null,
          l.sellBy?.slice(0, 10) ?? null,
        ]),
      ),
    ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Stocks"
        title="Stocks"
        subtitle="Disponibilité par kiosque, ruptures et lots périssables à écouler"
        actions={
          <Button onClick={exportCsv} disabled={!d}>
            Exporter
          </Button>
        }
      />
      <div className="grid gap-3 md:grid-cols-[1fr_1fr_2fr]">
        <Select
          label="Kiosque"
          value={kioskId}
          onChange={setKioskId}
          options={[
            { value: '', label: 'Tous les kiosques' },
            ...(d?.options ?? []).map((k) => ({ value: k.id, label: k.name })),
          ]}
        />
        <Select
          label="Région"
          value={region}
          onChange={setRegion}
          options={[
            { value: '', label: 'Toutes les régions' },
            ...REGIONS.map((r) => ({ value: r, label: r })),
          ]}
        />
        <SearchField
          label="Produit"
          placeholder="Tomates, oignons…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      {query.error ? (
        <ErrorNote error={query.error} />
      ) : !d ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Kpi
              label="Stock disponible"
              value={`${num(d.summary.totalKg)} kg`}
              hint={`${d.summary.kiosks} kiosque${d.summary.kiosks > 1 ? 's' : ''}`}
            />
            <Kpi
              label="Ruptures"
              value={d.summary.out}
              tone={d.summary.out ? 'coral' : 'green'}
              hint={d.summary.out ? 'Réassort à déclencher' : 'Aucune'}
            />
            <Kpi
              label="Sous le seuil minimum"
              value={d.summary.belowMin}
              hint="Alerte envoyée au franchisé"
            />
            <Kpi
              label="Lots à écouler"
              value={d.summary.overdue + d.summary.sellSoon}
              tone={d.summary.overdue ? 'coral' : 'green'}
              hint={`${d.summary.overdue} hors délai · ${d.summary.sellSoon} sous 48 h`}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
            <Card>
              <CardTitle>Alertes</CardTitle>
              <div className="p-5 pt-3">
                {d.alerts.length === 0 ? (
                  <Empty title="Aucune alerte">Tous les stocks sont au-dessus de leur seuil</Empty>
                ) : (
                  <ul className="flex flex-col">
                    {d.alerts.map((a) => (
                      <li
                        key={`${a.kioskId}-${a.key}-${a.kind}`}
                        className="flex flex-col gap-1 border-t border-line-soft py-3 first:border-t-0 first:pt-0"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <Badge tone={ALERT[a.kind].tone}>{ALERT[a.kind].label}</Badge>
                          <button
                            type="button"
                            onClick={() => setKioskId(a.kioskId)}
                            className="truncate text-table text-ink-muted underline-offset-2 hover:text-ink hover:underline"
                          >
                            {a.kioskName}
                          </button>
                        </div>
                        <p className="text-body">{a.message}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Card>
            <Card>
              <CardTitle>Disponibilité par produit</CardTitle>
              <div className="p-5 pt-3">
                <ProductBars products={d.products} />
              </div>
            </Card>
          </div>

          {selected ? (
            <KioskStock kiosk={selected} onBack={() => setKioskId('')} />
          ) : (
            <Table head={['Kiosque', 'Région', 'Produits', 'Stock', 'Alertes']}>
              {d.kiosks.map((k) => (
                <tr
                  key={k.id}
                  className="cursor-pointer hover:bg-page"
                  onClick={() => setKioskId(k.id)}
                >
                  <td className="font-medium">{k.name}</td>
                  <td className="text-ink-muted">{regionLabel(k.region)}</td>
                  <td className="tabular-nums">{k.lines.length}</td>
                  <td className="tabular-nums">{num(k.totalKg)} kg</td>
                  <td>
                    {k.alertCount ? (
                      <Badge tone="amber">
                        {k.alertCount} alerte{k.alertCount > 1 ? 's' : ''}
                      </Badge>
                    ) : (
                      <Badge tone="green">Rien à signaler</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </>
      )}
    </div>
  );
}

function ProductBars({ products }: { products: NetworkStock['products'] }) {
  if (!products.length) return <Empty title="Aucun produit en stock" />;
  const max = Math.max(...products.map((p) => p.totalKg), 1);
  return (
    <ul className="flex flex-col gap-3">
      {products.slice(0, 10).map((p) => (
        <li key={p.key}>
          <div className="flex items-baseline justify-between gap-3 text-body">
            <span className="truncate">{p.productName}</span>
            <span className="shrink-0 font-mono text-[12px] tabular-nums text-ink-muted">
              {num(p.totalKg)} kg · {p.kiosks} kiosque{p.kiosks > 1 ? 's' : ''}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 rounded-full bg-line-soft">
            <div
              className={p.totalKg ? 'h-full rounded-full bg-ink/70' : 'h-full'}
              style={{ width: `${(p.totalKg / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function KioskStock({
  kiosk,
  onBack,
}: {
  kiosk: NetworkStock['kiosks'][number];
  onBack: () => void;
}) {
  const can = useCan();
  const [edit, setEdit] = useState<StockLineDto | null>(null);
  return (
    <Card>
      <CardTitle
        action={
          <Button size="sm" onClick={onBack}>
            Tous les kiosques
          </Button>
        }
      >
        {kiosk.name}
        <span className="ml-2 font-normal text-ink-muted">
          {[kiosk.commune, kiosk.region && regionLabel(kiosk.region)].filter(Boolean).join(', ')} ·{' '}
          {num(kiosk.totalKg)} kg
        </span>
      </CardTitle>
      <div className="p-5 pt-3">
        {kiosk.lines.length === 0 ? (
          <Empty title="Aucun stock déclaré">Le franchisé n’a encore saisi aucun produit</Empty>
        ) : (
          <Table
            head={[
              'Produit',
              'Stock',
              'Seuil minimum',
              'Récolte',
              'À écouler avant',
              'État',
              ...(can('kiosks.activate') ? [''] : []),
            ]}
          >
            {kiosk.lines.map((l) => (
              <tr key={l.key}>
                <td>
                  <p className="font-medium">{l.productName}</p>
                  <p className="text-[12px] text-ink-muted">
                    {CATEGORY_LABEL[l.category] ?? l.category}
                  </p>
                </td>
                <td className="min-w-[180px]">
                  <StockBar line={l} />
                </td>
                <td className="tabular-nums">{l.minKg} kg</td>
                <td className="tabular-nums text-ink-muted">
                  {l.harvestedAt ? dayFmt(l.harvestedAt) : '—'}
                </td>
                <td className="tabular-nums">
                  {l.sellBy ? (
                    <span className={l.freshness === 'overdue' ? 'text-coral-ink' : ''}>
                      {dayFmt(l.sellBy)}
                      {l.daysLeft !== null && l.daysLeft > 0 && (
                        <span className="text-ink-muted"> · {l.daysLeft} j</span>
                      )}
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
                <td>
                  {l.alerts.length ? (
                    <div className="flex flex-col gap-1">
                      {l.alerts.map((a) => (
                        <Badge key={a.kind} tone={ALERT[a.kind].tone}>
                          {ALERT[a.kind].label}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <Badge tone="green">Disponible</Badge>
                  )}
                  <p className="mt-1 text-[12px] text-ink-faint">Mis à jour {ago(l.updatedAt)}</p>
                </td>
                {can('kiosks.activate') && (
                  <td>
                    <Button size="sm" onClick={() => setEdit(l)}>
                      Régler
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </Table>
        )}
      </div>
      {edit && <RulesModal kioskId={kiosk.id} line={edit} onClose={() => setEdit(null)} />}
    </Card>
  );
}

/** Barre de stock : remplissage sur la capacité, repère au seuil minimum. */
function StockBar({ line }: { line: StockLineDto }) {
  const cap = Math.max(line.capacityKg, line.stockKg, 1);
  const color =
    line.level === 'out' || line.level === 'critical'
      ? 'bg-flag-red'
      : line.level === 'low'
        ? 'bg-flag-yellow'
        : 'bg-flag-green';
  return (
    <div>
      <p className="tabular-nums">
        {num(line.stockKg)} kg <span className="text-ink-faint">/ {num(line.capacityKg)}</span>
      </p>
      <div className="relative mt-1.5 h-1.5 rounded-full bg-line-soft">
        <div
          className={`h-full rounded-full ${color}`}
          style={{ width: `${Math.min(100, (line.stockKg / cap) * 100)}%` }}
        />
        <span
          aria-hidden
          className="absolute -top-0.5 h-2.5 w-px bg-ink"
          style={{ left: `${Math.min(100, (line.minKg / cap) * 100)}%` }}
        />
      </div>
    </div>
  );
}

function RulesModal({
  kioskId,
  line,
  onClose,
}: {
  kioskId: string;
  line: StockLineDto;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [minKg, setMinKg] = useState(String(line.minKg));
  const [days, setDays] = useState(line.sellWithinDays ? String(line.sellWithinDays) : '');
  const save = useMutation({
    mutationFn: () =>
      setStockRules(kioskId, line.key, {
        minKg: Number(minKg),
        sellWithinDays: days ? Number(days) : null,
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['stocks'] });
      toast('Règles de stock enregistrées');
      onClose();
    },
    onError: () => toast('Enregistrement impossible', 'err'),
  });
  const valid = /^\d+$/.test(minKg) && (days === '' || (/^\d+$/.test(days) && Number(days) >= 1));
  return (
    <Modal
      title={line.productName}
      eyebrow="Règles de stock"
      width="max-w-md"
      onClose={onClose}
      footer={
        <>
          <Button
            variant="primary"
            disabled={!valid || save.isPending}
            onClick={() => save.mutate()}
          >
            Enregistrer
          </Button>
          <Button onClick={onClose}>Annuler</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 pb-2 text-body">
        <label className="flex flex-col gap-2">
          <span>Seuil minimum (kg)</span>
          <input
            inputMode="numeric"
            value={minKg}
            onChange={(e) => setMinKg(e.target.value)}
            className="h-10 rounded-ctl border border-line px-3 outline-none focus:border-action"
          />
          <span className="text-[12px] text-ink-muted">
            Sous ce seuil, le franchisé reçoit une alerte automatique
          </span>
        </label>
        <label className="flex flex-col gap-2">
          <span>Délai d’écoulement après récolte (jours)</span>
          <input
            inputMode="numeric"
            value={days}
            placeholder="Délai par défaut de la catégorie"
            onChange={(e) => setDays(e.target.value)}
            className="h-10 rounded-ctl border border-line px-3 outline-none placeholder:text-ink-faint focus:border-action"
          />
          <span className="text-[12px] text-ink-muted">
            Par défaut : fruits 5 j, légumes 7 j, tubercules 21 j, épices 60 j, légumineuses 90 j,
            céréales 120 j
          </span>
        </label>
      </div>
    </Modal>
  );
}
