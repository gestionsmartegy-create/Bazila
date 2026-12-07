import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { getPromotions, stopPromotion, type PromotionDto } from '../lib/admin-api';
import { useCan } from '../lib/auth';
import { fcfa, num } from '../lib/format';
import { Button, Empty, ErrorNote, Kpi, Loading, Modal, PageHeader, Table, useToast } from '../ui';
import { CATEGORY_LABEL, regionLabel } from './labels';
import { UserPanel } from './Users';

const endsIn = (iso: string) => {
  const h = Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 3_600_000));
  return h < 24 ? `${h} h` : `${Math.round(h / 24)} j`;
};

/** Promotions : invendus bradés par les producteurs, mis en avant à l'ouverture de l'application. */
export function Promotions() {
  const can = useCan();
  const q = useQuery({ queryKey: ['promotions'], queryFn: getPromotions });
  const [person, setPerson] = useState<string | null>(null);
  const [stop, setStop] = useState<PromotionDto | null>(null);
  const items = (q.data?.items ?? []).filter((p) => p.promo);
  const avg = items.length
    ? Math.round(items.reduce((n, p) => n + p.promo!.discountPct, 0) / items.length)
    : 0;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Promotions"
        title="Promotions"
        subtitle="Invendus bradés par les producteurs, affichés en premier à l’ouverture de l’application"
      />
      {q.error ? (
        <ErrorNote error={q.error} />
      ) : !q.data ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
            <Kpi label="Promotions en cours" value={items.length} />
            <Kpi label="Remise moyenne" value={`${avg} %`} hint="Plafonnée à 70 % par produit" />
            <Kpi
              label="Volume proposé"
              value={`${num(items.reduce((n, p) => n + p.quantityKg, 0))} kg`}
            />
          </div>
          {items.length === 0 ? (
            <Empty title="Aucune promotion en cours">
              Les producteurs peuvent brader un invendu de 1 à 14 jours depuis leur espace
            </Empty>
          ) : (
            <Table
              head={[
                'Produit',
                'Producteur',
                'Prix',
                'Remise',
                'Disponible',
                'Fin',
                ...(can('users.manage') ? [''] : []),
              ]}
            >
              {items.map((p) => (
                <tr key={p.id}>
                  <td>
                    <p className="font-medium">{p.name}</p>
                    <p className="text-[12px] text-ink-muted">
                      {CATEGORY_LABEL[p.category] ?? p.category}
                      {p.promo!.note && ` · ${p.promo!.note}`}
                    </p>
                  </td>
                  <td>
                    <button
                      type="button"
                      onClick={() => setPerson(p.producer.id)}
                      className="text-left underline-offset-2 hover:underline"
                    >
                      {p.producer.name}
                    </button>
                    <p className="text-[12px] text-ink-muted">{regionLabel(p.producer.region)}</p>
                  </td>
                  <td className="tabular-nums">
                    <p className="font-medium">{fcfa(p.promo!.pricePerKg)} / kg</p>
                    <p className="text-[12px] text-ink-faint line-through">
                      {fcfa(p.promo!.regularPricePerKg)}
                    </p>
                  </td>
                  <td className="tabular-nums text-action">−{p.promo!.discountPct} %</td>
                  <td className="tabular-nums">{num(p.quantityKg)} kg</td>
                  <td className="tabular-nums text-ink-muted">{endsIn(p.promo!.until)}</td>
                  {can('users.manage') && (
                    <td>
                      <Button size="sm" onClick={() => setStop(p)}>
                        Arrêter
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </Table>
          )}
        </>
      )}
      {person && <UserPanel id={person} onClose={() => setPerson(null)} />}
      {stop && <StopModal promo={stop} onClose={() => setStop(null)} />}
    </div>
  );
}

function StopModal({ promo, onClose }: { promo: PromotionDto; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const m = useMutation({
    mutationFn: () => stopPromotion(promo.id, reason.trim()),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['promotions'] });
      toast('Promotion arrêtée, le producteur est prévenu');
      onClose();
    },
    onError: () => toast('Action impossible', 'err'),
  });
  return (
    <Modal
      title={`Arrêter la promotion sur ${promo.name}`}
      eyebrow={promo.producer.name}
      width="max-w-md"
      onClose={onClose}
      footer={
        <>
          <Button
            variant="danger"
            disabled={reason.trim().length < 3 || m.isPending}
            onClick={() => m.mutate()}
          >
            Arrêter la promotion
          </Button>
          <Button onClick={onClose}>Annuler</Button>
        </>
      }
    >
      <label className="flex flex-col gap-2 pb-2 text-body">
        <span>Motif envoyé au producteur</span>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          maxLength={160}
          placeholder="Prix incohérent, produit hors saison…"
          className="rounded-ctl border border-line p-3 outline-none placeholder:text-ink-faint focus:border-action"
        />
      </label>
    </Modal>
  );
}
