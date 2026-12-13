import type { PlatformSettings } from '@bazila/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useState, type ReactNode } from 'react';
import { getSettings, getSettingsHistory, putSettings } from '../lib/admin-api';
import { useCan, useMe } from '../lib/auth';
import { dateTime, fcfa } from '../lib/format';
import { Button, Card, CardTitle, ErrorNote, Loading, PageHeader, Toggle, useToast } from '../ui';
import { DeliveryZonesCard, zonesSummary } from './DeliveryZones';

type Key = keyof PlatformSettings;
const NUMBERS: { key: Key; label: string; unit: string }[] = [
  {
    key: 'producerCommissionPercent',
    label: 'Taux de commission producteur (chaque vente, crédit commission compris)',
    unit: '%',
  },
  { key: 'franchiseCommissionPercent', label: 'Commission franchisé', unit: '%' },
  { key: 'deliveryMaxKg', label: 'Poids maximal au frais fixe de livraison', unit: 'kg' },
  { key: 'franchiseDeliveryFeeFcfa', label: 'Frais de livraison par un franchisé', unit: 'FCFA' },
  { key: 'withdrawalCapWithoutKycFcfa', label: 'Plafond de retrait sans KYC (mois)', unit: 'FCFA' },
  { key: 'cashOnDeliveryCapFcfa', label: 'Plafond du paiement à la livraison', unit: 'FCFA' },
  {
    key: 'cashCommissionPayHours',
    label: 'Délai pour régler la commission (paiement à la livraison)',
    unit: 'h',
  },
  {
    key: 'commissionCreditLowFcfa',
    label: 'Seuil d’alerte crédit commission bas (0 = pas d’alerte)',
    unit: 'FCFA',
  },
  { key: 'offerExpiryMinutes', label: 'Expiration des offres de négociation', unit: 'min' },
  { key: 'pickupReminderHours', label: 'Relance Click & Collect', unit: 'h' },
  { key: 'negotiationMinKg', label: 'Quantité minimale pour négocier', unit: 'kg' },
  {
    key: 'disputeFirstResponseHours',
    label: 'Délai cible de première réponse à un litige',
    unit: 'h',
  },
];
const LABEL: Partial<Record<Key, string>> = Object.fromEntries([
  ...NUMBERS.map((n) => [n.key, n.label]),
  ['kycDualControlHighRisk', 'Double contrôle KYC (risque élevé)'],
  ['payoutDualApprovalThresholdFcfa', 'Seuil de double approbation des retraits'],
  ['dailySummaryEnabled', 'Résumé opérationnel du matin'],
  ['kioskStockAlertEnabled', 'Alerte stock des kiosques'],
  ['supportPhone', 'Numéro du support'],
  ['oversupplyThresholdKg', 'Seuil de suroffre (kg)'],
  ['deliveryZones', 'Zones de livraison'],
]);

/** US-WEB-013 · Paramètres (A16). */
export function Settings() {
  const qc = useQueryClient();
  const toast = useToast();
  const can = useCan();
  const me = useMe();
  const navigate = useNavigate();
  const s = useQuery({ queryKey: ['settings'], queryFn: getSettings });
  const h = useQuery({ queryKey: ['settings-history'], queryFn: getSettingsHistory });
  const editable = can('settings.manage');
  const save = useMutation({
    mutationFn: (patch: Partial<PlatformSettings>) => putSettings(patch),
    onSuccess: async (_r, patch) => {
      toast(`${LABEL[Object.keys(patch)[0] as Key] ?? 'Paramètre'} : enregistré`);
      await qc.invalidateQueries({ queryKey: ['settings'] });
      await qc.invalidateQueries({ queryKey: ['settings-history'] });
    },
    onError: () => toast('La valeur n’a pas été enregistrée.', 'err'),
  });
  const cur = s.data?.current;

  return (
    <>
      <PageHeader
        eyebrow="A16 · Administration"
        title="Paramètres"
        subtitle="Définissez les règles de contrôle, droits et notifications."
      />
      {s.error ? <ErrorNote error={s.error} /> : null}
      {!cur ? (
        <Loading />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[1.6fr_1fr]">
          <div className="flex flex-col gap-4">
            <Card>
              <CardTitle>Contrôles et alertes</CardTitle>
              <div className="flex flex-col gap-3 p-5">
                <Rule
                  title="Validation KYC"
                  text="Double contrôle requis pour les dossiers à risque élevé"
                >
                  <Toggle
                    label="double contrôle KYC"
                    checked={cur.kycDualControlHighRisk}
                    disabled={!editable}
                    onChange={(v) => save.mutate({ kycDualControlHighRisk: v })}
                  />
                </Rule>
                <Rule
                  title="Paiements"
                  text={`Seuil d’approbation renforcée au-delà de ${fcfa(cur.payoutDualApprovalThresholdFcfa)} : deux approbateurs distincts (obligatoire).`}
                >
                  <NumberInput
                    value={cur.payoutDualApprovalThresholdFcfa}
                    disabled={!editable}
                    unit="FCFA"
                    step={50_000}
                    onSave={(v) => save.mutate({ payoutDualApprovalThresholdFcfa: v })}
                    label="Seuil de double approbation"
                  />
                </Rule>
                <Rule title="Notifications" text="Résumé opérationnel envoyé chaque matin">
                  <Toggle
                    label="résumé du matin"
                    checked={cur.dailySummaryEnabled}
                    disabled={!editable}
                    onChange={(v) => save.mutate({ dailySummaryEnabled: v })}
                  />
                </Rule>
                <Rule title="Réseau kiosques" text="Alerte stock automatique sous le seuil défini">
                  <Toggle
                    label="alerte stock kiosques"
                    checked={cur.kioskStockAlertEnabled}
                    disabled={!editable}
                    onChange={(v) => save.mutate({ kioskStockAlertEnabled: v })}
                  />
                </Rule>
              </div>
            </Card>
            <Card>
              <CardTitle>Règles métier</CardTitle>
              <div className="grid gap-3 p-5 sm:grid-cols-2">
                {NUMBERS.map((n) => (
                  <div key={n.key} className="rounded-card border border-line p-4">
                    <p className="text-table font-medium">{n.label}</p>
                    <div className="mt-2">
                      <NumberInput
                        value={cur[n.key] as number}
                        unit={n.unit}
                        disabled={!editable}
                        label={n.label}
                        onSave={(v) => save.mutate({ [n.key]: v } as Partial<PlatformSettings>)}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
            <DeliveryZonesCard
              zones={cur.deliveryZones}
              maxKg={cur.deliveryMaxKg}
              editable={editable}
              saving={save.isPending}
              onSave={(deliveryZones) => save.mutate({ deliveryZones })}
            />
          </div>
          <div className="flex flex-col gap-4">
            <Card className="p-5">
              <h2 className="text-h2">Accès administrateur</h2>
              <p className="mt-3 text-body">
                {me.data ? `Profil ${me.data.roleLabel} : ` : ''}
                {editable
                  ? 'droits de contrôle, d’approbation et de modification des paramètres.'
                  : 'consultation seule ; la modification est réservée au Super Admin.'}
              </p>
              {can('roles.manage') && (
                <Button className="mt-4 w-52" onClick={() => void navigate({ to: '/acces' })}>
                  Gérer les rôles
                </Button>
              )}
            </Card>
            <Card>
              <CardTitle>Historique des changements</CardTitle>
              <ul className="flex flex-col gap-3 p-5 text-table">
                {h.data?.items.length === 0 && (
                  <li className="text-ink-muted">Aucun changement enregistré.</li>
                )}
                {h.data?.items.map((c, i) => (
                  <li key={i}>
                    <p className="font-medium">{LABEL[c.key as Key] ?? c.key}</p>
                    <p className="text-ink-muted">
                      {fmt(c.oldValue)} → {fmt(c.newValue)} · {c.changedBy ?? '—'} ·{' '}
                      {dateTime(c.changedAt)}
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
const fmt = (v: unknown) =>
  v === null || v === undefined
    ? 'valeur par défaut'
    : Array.isArray(v)
      ? zonesSummary(v)
      : typeof v === 'boolean'
        ? v
          ? 'activé'
          : 'désactivé'
        : String(v);

function Rule({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-4 rounded-card border border-line p-4">
      <div className="min-w-0 flex-1">
        <p className="text-body font-medium">{title}</p>
        <p className="mt-1 text-table">{text}</p>
      </div>
      {children}
    </div>
  );
}

function NumberInput({
  value,
  onSave,
  unit,
  disabled,
  label,
  step = 1,
}: {
  value: number;
  onSave: (v: number) => void;
  unit: string;
  disabled: boolean;
  label: string;
  step?: number;
}) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const dirty = Number(v) !== value && v !== '';
  return (
    <div className="flex items-center gap-2">
      <input
        aria-label={label}
        type="number"
        min={0}
        step={step}
        value={v}
        disabled={disabled}
        onChange={(e) => setV(e.target.value)}
        className="h-9 w-32 rounded-ctl border border-line px-2 text-right text-body tabular-nums outline-none focus:border-action disabled:bg-page"
      />
      <span className="text-table text-ink-muted">{unit}</span>
      {dirty && !disabled && (
        <Button size="sm" variant="primary" onClick={() => onSave(Number(v))}>
          Enregistrer
        </Button>
      )}
    </div>
  );
}
