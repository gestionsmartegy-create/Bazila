import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '../lib/api';
import {
  getFinance,
  recordStatement,
  type Finance as FinanceData,
  type FinanceChannel,
  type FinancePeriod,
} from '../lib/admin-api';
import { useCan } from '../lib/auth';
import { dateTime, downloadCsv, fcfa, millions, num, pct } from '../lib/format';
import {
  Badge,
  Button,
  Card,
  CardTitle,
  ErrorNote,
  Kpi,
  Loading,
  Modal,
  PageHeader,
  Select,
  Table,
  Tabs,
  useToast,
} from '../ui';

const CATEGORY: Record<string, string> = {
  legumes: 'Légumes',
  fruits: 'Fruits',
  cereales: 'Céréales',
  legumineuses: 'Légumineuses',
  tubercules: 'Tubercules',
  epices: 'Épices',
};
const CHANNEL_DOT: Record<FinanceChannel, string> = {
  wave: '#1DC8F2',
  orange_money: '#FF7900',
  cash: '#5C6B61',
};
const PERIOD_LABEL: Record<FinancePeriod, string> = {
  '7j': '7 derniers jours',
  '30j': '30 derniers jours',
  '90j': '90 derniers jours',
  '12m': '12 derniers mois',
};
const MONTH = (key: string) =>
  new Date(`${key}-15T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'short', timeZone: 'UTC' });

/** A08 · Finance : où est l'argent, ce que BAZILA gagne, et le rapprochement des comptes. */
export function Finance() {
  const [period, setPeriod] = useState<FinancePeriod>('30j');
  const [statementFor, setStatementFor] = useState<FinanceChannel | null>(null);
  const can = useCan();
  const q = useQuery({ queryKey: ['finance', period], queryFn: () => getFinance(period) });
  const d = q.data;

  return (
    <>
      <PageHeader
        eyebrow="A08 · Trésorerie"
        title="Finance"
        subtitle="Soldes Wave et Orange Money, commission BAZILA, rapprochement et performance."
        actions={
          d && (
            <Button className="w-32" onClick={() => exportFinance(d)}>
              Exporter
            </Button>
          )
        }
      />
      <Tabs
        label="Période"
        value={period}
        onChange={setPeriod}
        items={(Object.keys(PERIOD_LABEL) as FinancePeriod[]).map((p) => ({
          value: p,
          label: PERIOD_LABEL[p],
        }))}
      />
      {q.error ? <ErrorNote error={q.error} /> : null}
      {!d ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi
              value={fcfa(d.commission.commissionFcfa)}
              label="Commission BAZILA"
              hint={`${d.commissionPercent} % de chaque vente · effectif ${d.commission.effectivePercent ?? '—'} %`}
            />
            <Kpi
              tone="ink"
              value={fcfa(d.commission.gmvFcfa)}
              label="Volume vendu (GMV)"
              hint={`${num(d.commission.orders)} commandes · ${pct(d.performance.growthPercent)} vs période précédente`}
            />
            <Kpi
              tone="lavender"
              value={fcfa(d.holdings.heldFcfa)}
              label="Fonds détenus"
              hint="Wave + Orange Money + espèces, selon la plateforme"
            />
            <Kpi
              tone={d.holdings.withdrawalsAwaiting ? 'amber' : 'green'}
              value={fcfa(d.holdings.withdrawalsAwaitingFcfa)}
              label="Retraits à valider"
              hint={`${d.holdings.withdrawalsAwaiting} demande${d.holdings.withdrawalsAwaiting > 1 ? 's' : ''} en attente`}
            />
          </div>

          <section aria-labelledby="accounts" className="flex flex-col gap-3">
            <h2 id="accounts" className="text-h2">
              Comptes et rapprochement
            </h2>
            <p className="text-body text-ink-muted">
              Le solde attendu est calculé par la plateforme (encaissé − versé − remboursé).
              Saisissez le solde lu sur le compte Wave ou Orange Money : l'écart apparaît aussitôt.
            </p>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-3">
              {d.accounts.map((a) => (
                <Card key={a.channel} className="flex flex-col gap-3 p-5">
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden
                      className="size-3 rounded-full"
                      style={{ background: CHANNEL_DOT[a.channel] }}
                    />
                    <h3 className="flex-1 text-table font-semibold">{a.label}</h3>
                    {a.gapFcfa === null ? (
                      <Badge tone="grey">Pas de relevé</Badge>
                    ) : a.gapFcfa === 0 ? (
                      <Badge tone="green">Rapproché</Badge>
                    ) : (
                      <Badge tone="coral">Écart</Badge>
                    )}
                  </div>
                  <p className="text-[24px] font-semibold tabular-nums">{fcfa(a.expectedFcfa)}</p>
                  <p className="-mt-2 text-[12px] text-ink-muted">Solde attendu</p>
                  <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-body">
                    <dt>Encaissé</dt>
                    <dd className="text-right tabular-nums">{fcfa(a.collectedFcfa)}</dd>
                    <dt>Versé aux producteurs</dt>
                    <dd className="text-right tabular-nums">− {fcfa(a.paidOutFcfa)}</dd>
                    <dt>Remboursé (litiges)</dt>
                    <dd className="text-right tabular-nums">− {fcfa(a.refundedFcfa)}</dd>
                    {a.statement && (
                      <>
                        <dt className="border-t border-line pt-1">
                          Relevé du {new Date(a.statement.asOf).toLocaleDateString('fr-FR')}
                        </dt>
                        <dd className="border-t border-line pt-1 text-right tabular-nums">
                          {fcfa(a.statement.balanceFcfa)}
                        </dd>
                        <dt className="font-semibold">Écart</dt>
                        <dd
                          className={
                            a.gapFcfa === 0
                              ? 'text-right font-semibold tabular-nums text-action'
                              : 'text-right font-semibold tabular-nums text-coral-ink'
                          }
                        >
                          {a.gapFcfa! > 0 ? '+' : ''}
                          {fcfa(a.gapFcfa!)}
                        </dd>
                      </>
                    )}
                  </dl>
                  {a.statement?.note && (
                    <p className="text-[12px] text-ink-muted">« {a.statement.note} »</p>
                  )}
                  {can('payouts.approve') && (
                    <Button className="mt-auto" onClick={() => setStatementFor(a.channel)}>
                      Saisir un relevé
                    </Button>
                  )}
                </Card>
              ))}
            </div>
          </section>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
            <Card className="pb-5">
              <CardTitle>Ce que représentent les fonds détenus</CardTitle>
              <div className="px-5 pt-3">
                <Breakdown d={d} />
              </div>
            </Card>
            <Card className="pb-5">
              <CardTitle>Commission par canal de paiement</CardTitle>
              <div className="flex flex-col gap-3 px-5 pt-3">
                {d.commission.byChannel.map((c) => (
                  <Bar
                    key={c.channel}
                    label={`${c.label} · ${num(c.orders)} cmd`}
                    value={c.commissionFcfa}
                    max={Math.max(1, ...d.commission.byChannel.map((x) => x.commissionFcfa))}
                    color={CHANNEL_DOT[c.channel]}
                    right={`${fcfa(c.commissionFcfa)} sur ${millions(c.gmvFcfa)} FCFA`}
                  />
                ))}
                <p className="text-[12px] text-ink-muted">
                  Exemple : une vente de 10 000 FCFA rapporte{' '}
                  {fcfa((10_000 * d.commissionPercent) / 100)} à BAZILA ; le producteur reçoit{' '}
                  {fcfa(10_000 - (10_000 * d.commissionPercent) / 100)}. Les frais de livraison (
                  {fcfa(d.commission.deliveryFeesFcfa)} sur la période) ne sont pas commissionnés.
                </p>
              </div>
            </Card>
          </div>

          <Card className="pb-5">
            <CardTitle>Commission BAZILA · 12 derniers mois</CardTitle>
            <Monthly d={d} />
          </Card>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
            <Card className="overflow-hidden">
              <CardTitle>Par catégorie</CardTitle>
              <div className="pt-3">
                <Table head={['Catégorie', 'Kg vendus', 'Volume', 'Commission']}>
                  {d.commission.byCategory.map((c) => (
                    <tr key={c.category}>
                      <td>{CATEGORY[c.category] ?? c.category}</td>
                      <td className="tabular-nums">{num(Math.round(c.kg))}</td>
                      <td className="tabular-nums">{fcfa(c.gmvFcfa)}</td>
                      <td className="font-semibold tabular-nums">{fcfa(c.commissionFcfa)}</td>
                    </tr>
                  ))}
                </Table>
              </div>
            </Card>
            <Card className="overflow-hidden">
              <CardTitle>Meilleurs producteurs</CardTitle>
              <div className="pt-3">
                <Table head={['Producteur', 'Commandes', 'Ventes', 'Commission']}>
                  {d.commission.topProducers.map((p) => (
                    <tr key={p.id}>
                      <td>{p.name}</td>
                      <td className="tabular-nums">{num(p.orders)}</td>
                      <td className="tabular-nums">{fcfa(p.gmvFcfa)}</td>
                      <td className="font-semibold tabular-nums">{fcfa(p.commissionFcfa)}</td>
                    </tr>
                  ))}
                </Table>
              </div>
            </Card>
          </div>

          <section aria-labelledby="perf" className="flex flex-col gap-3">
            <h2 id="perf" className="text-h2">
              Performance · {PERIOD_LABEL[period].toLowerCase()}
            </h2>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Kpi tone="ink" value={fcfa(d.performance.averageBasketFcfa)} label="Panier moyen" />
              <Kpi
                tone={(d.performance.paymentSuccessPercent ?? 100) < 90 ? 'coral' : 'green'}
                value={
                  d.performance.paymentSuccessPercent === null
                    ? '—'
                    : `${d.performance.paymentSuccessPercent} %`
                }
                label="Paiements mobiles réussis"
                hint={`${d.performance.failedPayments} échec${d.performance.failedPayments > 1 ? 's' : ''}`}
              />
              <Kpi
                tone="ink"
                value={`${num(d.performance.activeSellers)} / ${num(d.performance.buyers)}`}
                label="Vendeurs actifs / acheteurs"
                hint={`${d.performance.repeatBuyersPercent ?? '—'} % des acheteurs reviennent`}
              />
              <Kpi
                tone="lavender"
                value={
                  d.performance.averageDeliveryHours === null
                    ? '—'
                    : `${d.performance.averageDeliveryHours} h`
                }
                label="Délai moyen de livraison"
                hint="De la commande à la remise"
              />
            </div>
          </section>

          <Card className="overflow-hidden">
            <CardTitle>Historique des relevés</CardTitle>
            <div className="pt-3">
              {d.statements.length === 0 ? (
                <p className="px-5 pb-5 text-body text-ink-muted">Aucun relevé saisi.</p>
              ) : (
                <Table head={['Compte', 'Date du relevé', 'Solde déclaré', 'Saisi par', 'Note']}>
                  {d.statements.map((s) => (
                    <tr key={s.id}>
                      <td>{s.label}</td>
                      <td>{new Date(s.asOf).toLocaleDateString('fr-FR')}</td>
                      <td className="tabular-nums">{fcfa(s.balanceFcfa)}</td>
                      <td>
                        <p>{s.by}</p>
                        <p className="text-ink-muted">{dateTime(s.at)}</p>
                      </td>
                      <td className="text-ink-muted">{s.note ?? '—'}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </div>
          </Card>
        </>
      )}
      {statementFor && d && (
        <StatementModal
          channel={statementFor}
          expected={d.accounts.find((a) => a.channel === statementFor)!.expectedFcfa}
          onClose={() => setStatementFor(null)}
        />
      )}
    </>
  );
}

function Breakdown({ d }: { d: FinanceData }) {
  const h = d.holdings;
  const rows: [string, number, string][] = [
    ['Dû aux producteurs (ventes non retirées)', h.dueToProducersFcfa, '#007F40'],
    ['Commissions BAZILA', h.commissionFcfa, '#6258A0'],
    ['Frais de livraison', h.deliveryFeesFcfa, '#C9952B'],
    ['Payé, pas encore livré', h.paidNotDeliveredFcfa, '#1DC8F2'],
    ['Payé puis annulé (à rembourser)', h.paidCancelledFcfa, '#B24F59'],
  ];
  const total = Math.max(
    1,
    rows.reduce((n, r) => n + Math.max(0, r[1]), 0),
  );
  return (
    <div className="flex flex-col gap-3">
      <div className="flex h-3 overflow-hidden rounded-full bg-line-soft" aria-hidden>
        {rows.map(([l, v, c]) => (
          <span key={l} style={{ width: `${(Math.max(0, v) / total) * 100}%`, background: c }} />
        ))}
      </div>
      <dl className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2 text-body">
        {rows.map(([l, v, c]) => (
          <div key={l} className="contents">
            <span aria-hidden className="size-2.5 rounded-full" style={{ background: c }} />
            <dt>{l}</dt>
            <dd className="text-right tabular-nums">{fcfa(v)}</dd>
          </div>
        ))}
        <span />
        <dt className="border-t border-line pt-2 font-semibold">Total = fonds détenus</dt>
        <dd className="border-t border-line pt-2 text-right font-semibold tabular-nums">
          {fcfa(h.heldFcfa)}
        </dd>
      </dl>
      {h.unexplainedFcfa !== 0 && (
        <p className="rounded-ctl bg-coral p-3 text-[12px] text-coral-ink">
          {fcfa(h.unexplainedFcfa)} ne s'expliquent pas par les ventes enregistrées : à vérifier
          avec les relevés.
        </p>
      )}
    </div>
  );
}

function Bar({
  label,
  value,
  max,
  color,
  right,
}: {
  label: string;
  value: number;
  max: number;
  color: string;
  right: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-3 text-body">
        <span className="flex-1">{label}</span>
        <span className="tabular-nums text-ink-muted">{right}</span>
      </div>
      <div className="h-2.5 rounded-full bg-line-soft">
        <div
          className="h-full rounded-full"
          style={{ width: `${(value / max) * 100}%`, background: color }}
        />
      </div>
    </div>
  );
}

function Monthly({ d }: { d: FinanceData }) {
  const max = Math.max(1, ...d.monthly.map((m) => m.commissionFcfa));
  const k = (n: number) =>
    n >= 1_000_000 ? `${millions(n)}` : n >= 1000 ? `${Math.round(n / 1000)} k` : String(n);
  return (
    <div className="px-5 pt-4">
      <div className="flex h-52 items-end gap-1.5 sm:gap-3">
        {d.monthly.map((m) => (
          <div
            key={m.month}
            className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
            title={`${MONTH(m.month)} : ${fcfa(m.commissionFcfa)} de commission sur ${fcfa(m.gmvFcfa)} vendus · ${m.orders} commandes`}
          >
            <span className="text-[11px] tabular-nums text-ink-muted">
              {m.commissionFcfa ? k(m.commissionFcfa) : ''}
            </span>
            <div
              className="w-full rounded-t bg-action"
              style={{ height: `${(m.commissionFcfa / max) * 85}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-1.5 border-t border-line pt-2 sm:gap-3">
        {d.monthly.map((m) => (
          <span
            key={m.month}
            className="min-w-0 flex-1 truncate text-center text-[11px] text-ink-muted"
          >
            {MONTH(m.month)}
          </span>
        ))}
      </div>
      <p className="mt-3 text-[12px] text-ink-muted">
        Commission en FCFA par mois de livraison. Survolez un mois pour le volume vendu et le nombre
        de commandes. Le mois en cours n’est pas terminé.
      </p>
    </div>
  );
}

function StatementModal({
  channel,
  expected,
  onClose,
}: {
  channel: FinanceChannel;
  expected: number;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [provider, setProvider] = useState<FinanceChannel>(channel);
  const [balance, setBalance] = useState('');
  const [asOf, setAsOf] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const amount = Number(balance.replace(/\s/g, ''));
  const valid = balance.trim() !== '' && Number.isInteger(amount) && amount >= 0;
  const m = useMutation({
    mutationFn: () =>
      recordStatement({
        provider,
        balanceFcfa: amount,
        asOf,
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['finance'] });
      toast('Relevé enregistré au registre d’audit.');
      onClose();
    },
  });
  const field =
    'h-10 rounded-ctl border border-line bg-surface px-3 text-body outline-none focus:border-action';
  return (
    <Modal
      title="Saisir un relevé de compte"
      eyebrow="Rapprochement"
      width="max-w-lg"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" disabled={!valid || m.isPending} onClick={() => m.mutate()}>
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Select
          label="Compte"
          value={provider}
          onChange={(v) => setProvider(v as FinanceChannel)}
          options={[
            { value: 'wave', label: 'Wave' },
            { value: 'orange_money', label: 'Orange Money' },
            { value: 'cash', label: 'Espèces (caisse)' },
          ]}
        />
        <label className="flex flex-col gap-2 text-body">
          <span>Solde lu sur le compte (FCFA)</span>
          <input
            inputMode="numeric"
            value={balance}
            onChange={(e) => setBalance(e.target.value)}
            placeholder={String(expected)}
            className={field}
          />
          {valid && provider === channel && (
            <span className={amount === expected ? 'text-action' : 'text-coral-ink'}>
              Écart avec le solde attendu ({fcfa(expected)}) : {amount - expected > 0 ? '+' : ''}
              {fcfa(amount - expected)}
            </span>
          )}
        </label>
        <label className="flex flex-col gap-2 text-body">
          <span>Date du relevé</span>
          <input
            type="date"
            value={asOf}
            onChange={(e) => setAsOf(e.target.value)}
            className={field}
          />
        </label>
        <label className="flex flex-col gap-2 text-body">
          <span>Note (facultatif)</span>
          <input
            value={note}
            maxLength={300}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ex. relevé du portail Wave Business, 18 h"
            className={field}
          />
        </label>
        <p className="text-[12px] text-ink-muted">
          Le relevé est inscrit au registre d’audit et ne peut pas être modifié. En cas d’erreur,
          saisissez un nouveau relevé : le plus récent est utilisé.
        </p>
        {m.error && (
          <p className="text-coral-ink">
            {m.error instanceof ApiError ? m.error.message : 'Enregistrement impossible.'}
          </p>
        )}
      </div>
    </Modal>
  );
}

function exportFinance(d: FinanceData) {
  downloadCsv(`finance-${d.period}.csv`, [
    ['Compte', 'Encaissé', 'Versé', 'Remboursé', 'Solde attendu', 'Relevé', 'Écart'],
    ...d.accounts.map((a) => [
      a.label,
      a.collectedFcfa,
      a.paidOutFcfa,
      a.refundedFcfa,
      a.expectedFcfa,
      a.statement?.balanceFcfa ?? null,
      a.gapFcfa,
    ]),
    [],
    ['Mois', 'Volume', 'Commission', 'Commandes'],
    ...d.monthly.map((m) => [m.month, m.gmvFcfa, m.commissionFcfa, m.orders]),
  ]);
}
