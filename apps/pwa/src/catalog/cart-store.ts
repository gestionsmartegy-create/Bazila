import { useSyncExternalStore } from 'react';
import type { ProductCard } from '../lib/catalog-api.js';

/** Panier local (US-ACH-001 bouton « + », US-ACH-003). Persisté ; la synchronisation serveur arrive avec US-ACH-005. */
export interface CartLine {
  productId: string;
  name: string;
  pricePerKg: number;
  qtyKg: number;
  maxKg: number;
  producerName: string;
  category: ProductCard['category'];
}
const KEY = 'bazila.cart';
let lines: CartLine[] = (() => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as CartLine[];
  } catch {
    return [];
  }
})();
const listeners = new Set<() => void>();
const emit = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(lines));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
};

export function addToCart(p: ProductCard, qtyKg = 1) {
  const i = lines.findIndex((l) => l.productId === p.id);
  if (i >= 0)
    lines = lines.map((l, k) =>
      k === i ? { ...l, qtyKg: Math.min(l.maxKg, l.qtyKg + qtyKg) } : l,
    );
  else
    lines = [
      ...lines,
      {
        productId: p.id,
        name: p.name,
        pricePerKg: p.pricePerKg,
        qtyKg: Math.min(p.quantityKg, qtyKg),
        maxKg: p.quantityKg,
        producerName: p.producerName,
        category: p.category,
      },
    ];
  emit();
}
export function setCartQty(productId: string, qtyKg: number) {
  lines =
    qtyKg <= 0
      ? lines.filter((l) => l.productId !== productId)
      : lines.map((l) =>
          l.productId === productId ? { ...l, qtyKg: Math.min(l.maxKg, qtyKg) } : l,
        );
  emit();
}
export function clearCart() {
  lines = [];
  emit();
}
export function useCart() {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => lines,
    () => lines,
  );
}
export const cartCount = (ls: CartLine[]) => ls.reduce((n, l) => n + l.qtyKg, 0);
export const cartTotal = (ls: CartLine[]) => ls.reduce((n, l) => n + l.qtyKg * l.pricePerKg, 0);
