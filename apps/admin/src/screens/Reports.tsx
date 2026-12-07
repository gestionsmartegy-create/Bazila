import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { getReport, getReports, type ReportType } from '../lib/admin-api';
import { useCan } from '../lib/auth';
import { downloadCsv } from '../lib/format';
import {
  Banner,
  Button,
  Card,
  Empty,
  ErrorNote,
  Loading,
  Modal,
  PageHeader,
  Table,
  useToast,
} from '../ui';

/** US-WEB-012 · Rapports (A15). */
export function Reports() {
  const q = useQuery({ queryKey: ['reports'], queryFn: getReports });
  const [open, setOpen] = useState<ReportType | null>(null);
  const toast = useToast();
  return (
    <>
      <PageHeader
        eyebrow="A15 · Pilotage"
        title="Rapports"
        subtitle="Préparez les synthèses opérationnelles et financières du réseau."
      />
      <Banner
        tone="night"
        eyebrow="Exports fiables"
        title="Vos rapports, prêts à partager."
        action={
          <Button
            variant="light"
            className="w-44"
            onClick={() =>
              toast('Création de rapport personnalisé disponible dans le produit final')
            }
          >
            Créer un rapport
          </Button>
        }
      >
        Des synthèses lisibles pour le pilotage quotidien et les comités de direction.
      </Banner>
      {q.error ? <ErrorNote error={q.error} /> : null}
      {!q.data ? (
        <Loading />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
          {q.data.items.map((r) => (
            <Card key={r.type} className="p-5">
              <h2 className="text-h2">{r.title}</h2>
              <p className="mt-2 text-table font-semibold">{r.period}</p>
              <p className="mt-1 text-body">{r.text}</p>
              <Button className="mt-4 w-32" onClick={() => setOpen(r.type)}>
                Ouvrir
              </Button>
            </Card>
          ))}
        </div>
      )}
      {open && <ReportView type={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function ReportView({ type, onClose }: { type: ReportType; onClose: () => void }) {
  const can = useCan();
  const q = useQuery({ queryKey: ['report', type], queryFn: () => getReport(type) });
  const r = q.data;
  return (
    <Modal
      width="max-w-4xl"
      eyebrow={r?.period ?? ''}
      title={r?.title ?? 'Rapport'}
      onClose={onClose}
      footer={
        r && can('reports.export') ? (
          <Button
            variant="primary"
            onClick={() =>
              downloadCsv(`${type}-${new Date().toISOString().slice(0, 10)}.csv`, [
                r.columns,
                ...r.rows,
              ])
            }
          >
            Exporter en CSV
          </Button>
        ) : undefined
      }
    >
      {q.error ? (
        <ErrorNote error={q.error} />
      ) : !r ? (
        <Loading />
      ) : (
        <div className="flex flex-col gap-4 pb-2">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {r.summary.map((s) => (
              <div key={s.label} className="rounded-card border border-line p-4">
                <p className="text-[20px] font-semibold tabular-nums">{s.value}</p>
                <p className="text-table">{s.label}</p>
              </div>
            ))}
          </div>
          {r.rows.length === 0 ? (
            <Empty title="Aucune donnée sur la période." />
          ) : (
            <Table head={r.columns}>
              {r.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((c, j) => (
                    <td key={j}>{c}</td>
                  ))}
                </tr>
              ))}
            </Table>
          )}
        </div>
      )}
    </Modal>
  );
}
