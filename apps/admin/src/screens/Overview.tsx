import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { getOverview, type Overview as O } from '../lib/admin-api';
import { fcfa, millions, num, pct, time } from '../lib/format';
import { Badge, Button, Card, CardTitle, ErrorNote, Kpi, Loading, PageHeader, Table } from '../ui';
import { PROFILE_LABEL, RISK } from './labels';

/** US-WEB-002 · Vue d'ensemble (A01). */
export function Overview() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ['overview'], queryFn: () => getOverview() });
  const refresh = async () => qc.setQueryData(['overview'], await getOverview(true));
  const d = q.data;

  return (
    <>
      <PageHeader
        eyebrow="A01 · Pilotage"
        title="Vue d’ensemble"
        subtitle={`Activité du marché BAZILA · ${new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        actions={
          <Button onClick={() => void refresh()} className="w-40">
            Actualiser
          </Button>
        }
      />
      {q.error ? <ErrorNote error={q.error} /> : null}
      {!d ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <Kpi
              tone="green"
              value={millions(d.kpis.gmvMonthFcfa)}
              label="Volume de transactions"
              hint={`FCFA · 30 derniers jours · ${pct(d.kpis.gmvChangePct)}`}
              onClick={() => void navigate({ to: '/transactions' })}
            />
            <Kpi
              tone="lavender"
              value={num(d.kpis.activeProducers)}
              label="Producteurs actifs"
              hint={`+${d.kpis.producersNewMonth} nouveaux ce mois`}
              onClick={() => void navigate({ to: '/utilisateurs', search: { role: 'producteur' } })}
            />
            <Kpi
              tone="amber"
              value={num(d.kpis.deliveredOrders30d)}
              label="Commandes livrées"
              hint="Sur les 30 derniers jours"
            />
            <Kpi
              tone="coral"
              value={num(d.kpis.casesToHandle)}
              label="Cas à traiter"
              hint={`KYC, paiements et litiges · ${d.kpis.urgentCases} urgent${d.kpis.urgentCases > 1 ? 's' : ''}`}
            />
          </div>

          <Card className="flex flex-wrap items-center gap-4 p-5">
            <div className="min-w-0 flex-1">
              <h2 className="text-h2">
                {d.kpis.casesToHandle} décision{d.kpis.casesToHandle > 1 ? 's' : ''} en attente
              </h2>
              <p className="mt-1 text-body text-ink-muted">
                Dossiers KYC, retraits et litiges, les plus urgents d’abord
              </p>
            </div>
            <Button
              variant="primary"
              className="w-48"
              onClick={() => void navigate({ to: '/kyc' })}
            >
              Ouvrir les files
            </Button>
          </Card>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Card>
              <CardTitle>Volume de transactions</CardTitle>
              <p className="px-5 pt-3 text-[28px] font-medium tabular-nums">
                {fcfa(d.series.at(-1)?.gmvFcfa ?? 0)}{' '}
                <span className="text-[15px] text-ink-muted">ce mois</span>
              </p>
              <Bars series={d.series} />
            </Card>
            <Card>
              <CardTitle>À surveiller</CardTitle>
              <div className="flex flex-col p-2 pt-3">
                <Watch
                  tone="amber"
                  title={
                    d.watch.unusualPayments === null
                      ? 'Paiements inhabituels'
                      : `${d.watch.unusualPayments} paiements inhabituels`
                  }
                  text={
                    d.watch.unusualPayments === null
                      ? 'Disponible avec la validation des retraits'
                      : 'Montant ou bénéficiaire à vérifier'
                  }
                  action="Ouvrir la file paiements"
                  onClick={() => void navigate({ to: '/paiements' })}
                />
                <Watch
                  tone="coral"
                  title={`${d.watch.highRiskKyc} KYC à risque élevé`}
                  text="Document ou cohérence à revoir"
                  action="Décision humaine"
                  onClick={() => void navigate({ to: '/kyc', search: { onglet: 'risque' } })}
                />
                {d.watch.kiosksUnderStock !== null && (
                  <Watch
                    tone="amber"
                    title={`${d.watch.kiosksUnderStock} kiosques sous seuil`}
                    text="Rupture de stock probable"
                    onClick={() => void navigate({ to: '/kiosques' })}
                  />
                )}
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Card>
              <CardTitle>Derniers dossiers reçus</CardTitle>
              <div className="p-5">
                {d.latestKyc.length === 0 ? (
                  <p className="text-body text-ink-muted">Aucun dossier KYC en attente.</p>
                ) : (
                  <Table head={['Dossier', 'Profil', 'Risque', '']}>
                    {d.latestKyc.map((k) => (
                      <tr key={k.userId}>
                        <td>{k.name}</td>
                        <td>
                          {PROFILE_LABEL[k.profile] ?? k.profile}
                          {k.place ? ` · ${k.place}` : ''}
                        </td>
                        <td>
                          <Badge tone={RISK[k.risk].tone}>{RISK[k.risk].label}</Badge>
                        </td>
                        <td className="text-right">
                          <Button
                            size="sm"
                            onClick={() =>
                              void navigate({ to: '/kyc', search: { dossier: k.userId } })
                            }
                          >
                            Examiner
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </Table>
                )}
                <Button className="mt-4 w-56" onClick={() => void navigate({ to: '/kyc' })}>
                  Voir tous les dossiers
                </Button>
              </div>
            </Card>
            <Card>
              <CardTitle>Activité de la plateforme</CardTitle>
              <ul className="flex flex-col gap-3 p-5 text-table">
                {d.activity.length === 0 && (
                  <li className="text-ink-muted">Aucune décision enregistrée pour l’instant.</li>
                )}
                {d.activity.map((a, i) => (
                  <li key={i} className="grid grid-cols-[52px_1fr] gap-3">
                    <time className="tabular-nums text-ink-muted">{time(a.at)}</time>
                    <span>
                      {a.label}
                      {a.detail ? ` · ${a.detail}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
          <p className="text-[12px] text-ink-muted">
            Calculé à {time(d.computedAt)} · mis en cache 5 minutes.
          </p>
        </>
      )}
    </>
  );
}

function Watch({
  tone,
  title,
  text,
  action,
  onClick,
}: {
  tone: 'amber' | 'coral';
  title: string;
  text: string;
  action?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="grid grid-cols-[8px_1fr] items-start gap-x-3 rounded-ctl p-3 text-left transition-colors hover:bg-line-soft"
    >
      <span
        aria-hidden
        className={`mt-1.5 size-2 rounded-full ${tone === 'coral' ? 'bg-flag-red' : 'bg-flag-yellow ring-1 ring-black/15'}`}
      />
      <p className="text-body font-medium">{title}</p>
      <p className="col-start-2 mt-1 text-table text-ink-muted">
        {text}
        {action ? ` · ${action}` : ''}
      </p>
    </button>
  );
}

/** Histogramme sur 12 mois, le mois en cours en vert plein (A01). */
function Bars({ series }: { series: O['series'] }) {
  const max = Math.max(1, ...series.map((s) => s.gmvFcfa));
  return (
    <div className="px-5 pb-5 pt-4">
      <div
        className="flex h-44 items-end gap-2"
        role="img"
        aria-label="Volume de transactions sur 12 mois"
      >
        {series.map((s, i) => (
          <div key={s.label + i} className="flex flex-1 flex-col items-center gap-2">
            <div
              title={`${s.label} : ${fcfa(s.gmvFcfa)}`}
              className={`w-full rounded-t ${i === series.length - 1 ? 'bg-action' : 'bg-line'}`}
              style={{ height: `${Math.max(4, (s.gmvFcfa / max) * 160)}px` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-1 text-[11px] text-ink-muted md:gap-2">
        {series.map((s, i) => (
          <span key={s.label + i} className="min-w-0 flex-1 truncate text-center capitalize">
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}
