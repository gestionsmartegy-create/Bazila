import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { getOverview, type Overview as O } from '../lib/admin-api';
import { useMe } from '../lib/auth';
import { fcfa, millions, num, pct, time } from '../lib/format';
import { Badge, Button, Card, CardTitle, ErrorNote, Kpi, Loading, PageHeader, Table } from '../ui';
import { PROFILE_LABEL, RISK } from './labels';

/** US-WEB-002 · Vue d'ensemble (A01). */
export function Overview() {
  const me = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ['overview'], queryFn: () => getOverview() });
  const refresh = async () => qc.setQueryData(['overview'], await getOverview(true));
  const d = q.data;

  return (
    <>
      <PageHeader
        eyebrow="A01 · Pilotage"
        title={me.data?.firstName ? `Bonjour, ${me.data.firstName}.` : 'Vue d’ensemble'}
        subtitle="Voici l’activité BAZILA MARKET aujourd’hui."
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

          <section className="rounded-card bg-action p-6 text-white">
            <p className="text-table font-semibold">
              {d.kpis.casesToHandle} actions demandent une décision
            </p>
            <h2 className="mt-3 text-[22px] font-semibold">Votre file de priorité</h2>
            <p className="mt-3 text-body">
              Traitez les validations à fort impact avant la fin de journée.
            </p>
            <Button
              variant="light"
              className="mt-4 w-60"
              onClick={() => void navigate({ to: '/kyc' })}
            >
              Ouvrir les files d’action
            </Button>
          </section>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Card>
              <CardTitle>Volume de transactions</CardTitle>
              <p className="px-5 pt-3 text-[22px] font-semibold tabular-nums">
                {fcfa(d.series.at(-1)?.gmvFcfa ?? 0)}{' '}
                <span className="text-ink-muted">· ce mois</span>
              </p>
              <Bars series={d.series} />
            </Card>
            <Card>
              <CardTitle>À surveiller</CardTitle>
              <div className="flex flex-col gap-3 p-5">
                <Watch
                  tone="bg-amber"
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
                  tone="bg-coral"
                  title={`${d.watch.highRiskKyc} KYC à risque élevé`}
                  text="Document ou cohérence à revoir"
                  action="Décision humaine"
                  onClick={() => void navigate({ to: '/kyc', search: { onglet: 'risque' } })}
                />
                <Watch
                  tone="bg-lavender"
                  title={
                    d.watch.kiosksUnderStock === null
                      ? 'Kiosques sous seuil'
                      : `${d.watch.kiosksUnderStock} kiosques sous seuil`
                  }
                  text={
                    d.watch.kiosksUnderStock === null
                      ? 'Disponible avec le réseau de kiosques'
                      : 'Rupture de stock probable'
                  }
                  onClick={() => void navigate({ to: '/kiosques' })}
                />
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
                    <span className="font-semibold">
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
  tone: string;
  title: string;
  text: string;
  action?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-card p-4 text-left transition hover:brightness-[.98] ${tone}`}
    >
      <p className="text-body font-semibold">{title}</p>
      <p className="mt-2 text-table">{text}</p>
      {action && <p className="mt-2 text-[12px] font-semibold">{action}</p>}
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
              className={`w-full rounded-t ${i === series.length - 1 ? 'bg-action' : 'bg-action-soft'}`}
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
