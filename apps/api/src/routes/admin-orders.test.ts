import { describe, expect, it } from 'vitest';
import type { OrderRecord } from '../orders/repo.js';
import { lateReason } from './admin-orders.js';

const H = 3_600_000;
const now = new Date('2026-12-02T12:00:00Z').getTime();
const o = (p: Partial<OrderRecord>) =>
  ({
    status: 'confirmed',
    mode: 'delivery',
    createdAt: new Date(now - 2 * H),
    confirmedAt: new Date(now - 2 * H),
    ...p,
  }) as OrderRecord;

describe('lateReason', () => {
  it('signale les commandes bloquées', () => {
    expect(
      lateReason(o({ status: 'pending_payment', createdAt: new Date(now - H) }), null, now),
    ).toBe('Paiement non abouti');
    expect(lateReason(o({ confirmedAt: new Date(now - 30 * H) }), null, now)).toBe(
      'Préparation non commencée',
    );
    expect(
      lateReason(o({ status: 'in_transit', confirmedAt: new Date(now - 50 * H) }), null, now),
    ).toBe('Livraison en retard');
    expect(
      lateReason(o({ status: 'ready_for_pickup', mode: 'pickup' }), new Date(now - 49 * H), now),
    ).toBe('Non retirée au kiosque');
  });
  it('laisse tranquilles les commandes dans les temps ou terminées', () => {
    expect(lateReason(o({}), null, now)).toBeNull();
    expect(
      lateReason(o({ status: 'delivered', confirmedAt: new Date(now - 90 * H) }), null, now),
    ).toBeNull();
  });
});
