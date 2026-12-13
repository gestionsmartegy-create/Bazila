import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../i18n/index.js';
import type { CashCommissionDto, OrderDetail } from '../lib/orders-api.js';
import { CommissionPanel } from './CommissionPanel.js';

const order = (commission: Partial<CashCommissionDto>, extra: Partial<OrderDetail> = {}) =>
  ({
    id: 'o1',
    status: 'confirmed',
    cash: { buyerConfirmedAt: null, producers: [], settled: false },
    commission: {
      id: 'c1',
      amountFcfa: 500,
      status: 'due',
      dueBy: new Date(Date.now() + 3_600_000).toISOString(),
      paidAt: null,
      claimReason: null,
      decisionNote: null,
      refundRef: null,
      ...commission,
    },
    ...extra,
  }) as OrderDetail;

const show = (o: OrderDetail, draft: string | null = null, onDraft = vi.fn()) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CommissionPanel order={o} draft={draft} onDraft={onDraft} />
    </QueryClientProvider>,
  );

describe('CommissionPanel (paiement à la livraison, vue producteur)', () => {
  afterEach(cleanup);
  it('commission à régler : montant et paiement Wave / Orange Money', () => {
    show(order({}));
    expect(screen.getByText('Validez la commande')).toBeTruthy();
    expect(screen.getByText(/réglez 500\sFCFA de commission/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Payer avec Wave/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Payer avec Orange Money/ })).toBeTruthy();
  });

  it('commission réglée : recours si la livraison n’a pas eu lieu', () => {
    const onDraft = vi.fn();
    show(order({ status: 'paid' }, { status: 'delivered' }), null, onDraft);
    expect(screen.getByText(/Commission réglée/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Livraison non effectuée/ }));
    expect(onDraft).toHaveBeenCalledWith('');
  });

  it('pas de recours une fois la réception confirmée par l’acheteur', () => {
    show(
      order(
        { status: 'paid' },
        {
          status: 'delivered',
          cash: { buyerConfirmedAt: new Date().toISOString(), producers: [], settled: false },
        },
      ),
    );
    expect(screen.queryByRole('button', { name: /Livraison non effectuée/ })).toBeNull();
  });

  it('réclamation en cours puis remboursement', () => {
    const { unmount } = show(order({ status: 'claimed' }));
    expect(screen.getByText(/Réclamation en cours/)).toBeTruthy();
    unmount();
    show(order({ status: 'refunded', refundRef: 'WAVE-42' }));
    expect(screen.getByText('Commission remboursée (réf. WAVE-42).')).toBeTruthy();
  });
});
