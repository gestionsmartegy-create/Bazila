import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import '../i18n/index.js';
import type { ProductCard as Card } from '../lib/catalog-api.js';
import { ProductCard } from './ProductCard.js';

const base: Card = {
  id: 'p1',
  name: 'Tomates',
  category: 'legumes',
  pricePerKg: 750,
  quantityKg: 120,
  available: true,
  region: 'thies',
  commune: 'Thiès',
  certified: false,
  photoUrl: null,
  ratingAvg: null,
  ratingCount: 0,
  producerName: 'Awa',
};
const noop = () => undefined;

describe('ProductCard', () => {
  afterEach(cleanup);

  it('met en avant une promotion : remise, ancien prix barré, fin', () => {
    const until = new Date(Date.now() + 3 * 86_400_000 - 60_000).toISOString();
    const { container } = render(
      <ProductCard
        p={{
          ...base,
          promo: {
            pricePerKg: 750,
            regularPricePerKg: 1000,
            discountPct: 25,
            until,
            note: null,
          },
        }}
        onOpen={noop}
        onToggleFavorite={noop}
        onAdd={noop}
      />,
    );
    expect(screen.getByText(/−25\s%/)).toBeTruthy();
    expect(container.querySelector('s')?.textContent).toContain('1');
    expect(screen.getByText('Encore 3 jours')).toBeTruthy();
  });

  it('sans promotion, pas de badge ni de prix barré', () => {
    const { container } = render(
      <ProductCard p={base} onOpen={noop} onToggleFavorite={noop} onAdd={noop} />,
    );
    expect(container.querySelector('s')).toBeNull();
    expect(screen.queryByText(/Encore/)).toBeNull();
  });
});
