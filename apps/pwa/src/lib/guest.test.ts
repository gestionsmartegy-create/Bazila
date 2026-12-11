import { describe, expect, it } from 'vitest';
import { isGuestPath } from './guest.js';

describe('isGuestPath (App Store 5.1.1(v))', () => {
  it('ouvre le catalogue, la recherche, les fiches produit et le panier aux visiteurs', () => {
    for (const p of ['/', '/home', '/search', '/products/abc', '/cart', '/onboarding/role'])
      expect(isGuestPath(p)).toBe(true);
  });
  it('réserve les espaces liés à un compte', () => {
    for (const p of [
      '/orders',
      '/orders/abc',
      '/profile',
      '/favorites',
      '/checkout',
      '/producer/products',
      '/producer/products/abc',
      '/franchise/stock',
      '/admin/users',
    ])
      expect(isGuestPath(p)).toBe(false);
  });
});
