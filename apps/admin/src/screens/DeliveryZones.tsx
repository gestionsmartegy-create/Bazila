import { SENEGAL_REGIONS, type DeliveryZone } from '@bazila/shared';
import { useEffect, useState } from 'react';
import { fcfa } from '../lib/format';
import { Button, Card, CardTitle, Toggle } from '../ui';

const slug = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 30) || 'zone';

/** Résumé lisible d'une liste de zones (historique des changements). */
export const zonesSummary = (v: unknown) =>
  Array.isArray(v)
    ? (v as DeliveryZone[])
        .map((z) => `${z.name} ${fcfa(z.feeFcfa)}${z.active ? '' : ' (désactivée)'}`)
        .join(', ') || 'aucune zone'
    : String(v);

/**
 * Zones de livraison : frais fixe par zone, selon le département de l'adresse de l'acheteur.
 * Un département ne peut appartenir qu'à une seule zone active.
 */
export function DeliveryZonesCard({
  zones,
  maxKg,
  editable,
  saving,
  onSave,
}: {
  zones: DeliveryZone[];
  maxKg: number;
  editable: boolean;
  saving: boolean;
  onSave: (zones: DeliveryZone[]) => void;
}) {
  const [draft, setDraft] = useState(zones);
  useEffect(() => setDraft(zones), [zones]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(zones);
  const patch = (i: number, p: Partial<DeliveryZone>) =>
    setDraft((d) => d.map((z, j) => (j === i ? { ...z, ...p } : z)));
  /** Département déjà couvert par une autre zone active. */
  const takenBy = (i: number, dep: string) =>
    draft.find((z, j) => j !== i && z.active && z.departments.includes(dep))?.name;
  const valid = draft.every(
    (z) =>
      z.name.trim() &&
      Number.isInteger(z.feeFcfa) &&
      z.feeFcfa >= 0 &&
      (!z.active || z.departments.every((d) => !takenBy(draft.indexOf(z), d))),
  );
  const add = () => {
    const ids = new Set(draft.map((z) => z.id));
    let id = 'zone';
    for (let n = 2; ids.has(id); n++) id = `zone-${n}`;
    setDraft((d) => [...d, { id, name: '', feeFcfa: 2000, departments: [], active: true }]);
  };

  return (
    <Card>
      <CardTitle
        action={
          editable ? (
            <Button size="sm" onClick={add}>
              Ajouter une zone
            </Button>
          ) : null
        }
      >
        Zones de livraison
      </CardTitle>
      <p className="px-5 pt-2 text-table text-ink-muted">
        Le frais d’une zone s’applique selon le département de l’adresse de l’acheteur, jusqu’à{' '}
        {maxKg} kg. Au-delà, la livraison est à convenir avec le producteur. Hors zone, l’acheteur
        voit « Votre adresse n’est pas encore prise en charge », sauf si un kiosque de sa région
        assure la livraison.
      </p>
      <div className="flex flex-col gap-3 p-5">
        {draft.length === 0 && (
          <p className="text-table text-ink-muted">
            Aucune zone : aucune adresse n’est desservie hors kiosques.
          </p>
        )}
        {draft.map((z, i) => (
          <div key={i} className="rounded-card border border-line p-4">
            <div className="flex flex-wrap items-center gap-3">
              <input
                aria-label="Nom de la zone"
                value={z.name}
                placeholder="Nom de la zone"
                disabled={!editable}
                onChange={(e) =>
                  patch(i, {
                    name: e.target.value,
                    // L'identifiant suit le nom tant que la zone n'est pas enregistrée.
                    ...(zones.some((o) => o.id === z.id)
                      ? {}
                      : {
                          id: draft.some((o, j) => j !== i && o.id === slug(e.target.value))
                            ? `${slug(e.target.value)}-${i + 1}`
                            : slug(e.target.value),
                        }),
                  })
                }
                className="h-9 min-w-0 flex-1 rounded-ctl border border-line px-2 text-body outline-none focus:border-action disabled:bg-page"
              />
              <input
                aria-label={`Frais de livraison ${z.name}`}
                type="number"
                min={0}
                step={500}
                value={z.feeFcfa}
                disabled={!editable}
                onChange={(e) => patch(i, { feeFcfa: Number(e.target.value) })}
                className="h-9 w-28 rounded-ctl border border-line px-2 text-right text-body tabular-nums outline-none focus:border-action disabled:bg-page"
              />
              <span className="text-table text-ink-muted">FCFA</span>
              <Toggle
                label={`zone ${z.name}`}
                checked={z.active}
                disabled={!editable}
                onChange={(v) => patch(i, { active: v })}
              />
              {editable && (
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => setDraft((d) => d.filter((_, j) => j !== i))}
                >
                  Supprimer
                </Button>
              )}
            </div>
            <details className="mt-3" open={z.departments.length === 0}>
              <summary className="cursor-pointer text-table">
                {z.departments.length
                  ? `Départements : ${z.departments.join(', ')}`
                  : 'Choisir les départements'}
              </summary>
              <div className="mt-2 flex flex-col gap-2">
                {SENEGAL_REGIONS.map((r) => (
                  <fieldset key={r.code} className="flex flex-wrap items-center gap-2">
                    <legend className="mb-1 text-caption text-ink-muted">{r.name}</legend>
                    {r.departments.map((dep) => {
                      const other = takenBy(i, dep);
                      const on = z.departments.includes(dep);
                      return (
                        <label
                          key={dep}
                          title={other ? `Déjà dans la zone « ${other} »` : undefined}
                          className={`flex items-center gap-1.5 rounded-ctl border px-2 py-1 text-table ${on ? 'border-action bg-action-soft' : 'border-line'} ${other && !on ? 'opacity-50' : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={on}
                            disabled={!editable || (Boolean(other) && !on && z.active)}
                            onChange={(e) =>
                              patch(i, {
                                departments: e.target.checked
                                  ? [...z.departments, dep]
                                  : z.departments.filter((d) => d !== dep),
                              })
                            }
                          />
                          {dep}
                        </label>
                      );
                    })}
                  </fieldset>
                ))}
              </div>
            </details>
          </div>
        ))}
        {editable && dirty && (
          <div className="flex items-center justify-end gap-3">
            {!valid && (
              <p className="text-table text-coral-ink">
                Chaque zone a besoin d’un nom, et un département ne peut être que dans une zone
                active.
              </p>
            )}
            <Button onClick={() => setDraft(zones)}>Annuler</Button>
            <Button
              variant="primary"
              disabled={!valid || saving}
              onClick={() => onSave(draft.map((z) => ({ ...z, name: z.name.trim() })))}
            >
              Enregistrer les zones
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}
