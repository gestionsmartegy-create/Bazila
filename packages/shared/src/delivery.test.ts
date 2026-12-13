import { describe, expect, it } from 'vitest';
import { DEFAULT_DELIVERY_ZONES, DeliveryZones, quoteDelivery } from './delivery.js';
import { DEFAULT_SETTINGS, PlatformSettingsPatch } from './settings.js';

const base = {
  zones: DEFAULT_DELIVERY_ZONES,
  maxKg: 20,
  franchiseFeeFcfa: 2000,
  kioskInRegion: false,
};

describe('quoteDelivery', () => {
  it('applique le frais de la zone du département', () => {
    expect(
      quoteDelivery({ ...base, region: 'dakar', department: 'Guédiawaye', weightKg: 8 }),
    ).toMatchObject({ status: 'zone', zoneName: 'Banlieue', feeFcfa: 3000 });
  });
  it('ignore une zone désactivée', () => {
    const zones = DEFAULT_DELIVERY_ZONES.map((z) => ({ ...z, active: z.id !== 'dakar' }));
    expect(
      quoteDelivery({ ...base, zones, region: 'dakar', department: 'Dakar', weightKg: 1 }).status,
    ).toBe('not_served');
  });
  it('hors zone : franchisé si un kiosque est dans la région, sinon non desservi', () => {
    const q = { ...base, region: 'kolda', department: 'Kolda', weightKg: 5 };
    expect(quoteDelivery(q).status).toBe('not_served');
    expect(quoteDelivery({ ...q, kioskInRegion: true })).toMatchObject({
      status: 'franchise',
      feeFcfa: 2000,
    });
    expect(quoteDelivery({ ...q, kioskInRegion: true, weightKg: 50 }).status).toBe('over_weight');
  });
  it('adresse sans département', () => {
    expect(quoteDelivery({ ...base, region: 'dakar', department: null, weightKg: 1 }).status).toBe(
      'address_incomplete',
    );
  });
});

describe('réglage des zones', () => {
  it('valeurs par défaut : Dakar 2 000, banlieue 3 000, plafond 20 kg', () => {
    expect(DEFAULT_SETTINGS.deliveryZones.map((z) => z.feeFcfa)).toEqual([2000, 3000]);
    expect(DEFAULT_SETTINGS.deliveryMaxKg).toBe(20);
  });
  it('refuse un département dans deux zones actives et les identifiants en double', () => {
    const dup = [...DEFAULT_DELIVERY_ZONES, { ...DEFAULT_DELIVERY_ZONES[0]!, id: 'autre' }];
    expect(DeliveryZones.safeParse(dup).success).toBe(false);
    expect(
      DeliveryZones.safeParse(dup.map((z) => (z.id === 'autre' ? { ...z, active: false } : z)))
        .success,
    ).toBe(true);
    expect(
      DeliveryZones.safeParse([DEFAULT_DELIVERY_ZONES[0], DEFAULT_DELIVERY_ZONES[0]]).success,
    ).toBe(false);
  });
  it('la modification partielle accepte les zones seules', () => {
    const r = PlatformSettingsPatch.safeParse({ deliveryZones: DEFAULT_DELIVERY_ZONES });
    expect(r.success).toBe(true);
    expect(Object.keys(r.data ?? {})).toEqual(['deliveryZones']);
  });
});
