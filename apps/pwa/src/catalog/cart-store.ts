import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { getCart, mergeCart, setCartItem, type CartDto } from '../lib/cart-api.js';
import type { ProductCard } from '../lib/catalog-api.js';
import { queryClient } from '../lib/query-client.js';
import { getAccessToken } from '../lib/session.js';

/** Panier local (hors connexion). Fusionné dans le panier serveur à la première lecture connectée (US-ACH-005). */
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
function addLocal(p: ProductCard, qtyKg: number) {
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
export function clearLocalCart() {
  lines = [];
  emit();
}
export const useLocalCart = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => lines,
    () => lines,
  );

/** Ajout au panier : serveur si connecté (mise à jour optimiste du compteur), sinon local. */
export async function addToCart(p: ProductCard, qtyKg = 1) {
  if (!getAccessToken()) return addLocal(p, qtyKg);
  const current = queryClient.getQueryData<CartDto>(['cart']);
  const existing = current?.lines.find((l) => l.product.id === p.id)?.qtyKg ?? 0;
  if (current)
    queryClient.setQueryData<CartDto>(['cart'], {
      ...current,
      summary: { ...current.summary, itemCount: current.summary.itemCount + qtyKg },
    });
  const next = await setCartItem(p.id, Math.min(p.quantityKg, existing + qtyKg));
  queryClient.setQueryData(['cart'], next);
}

/** Panier serveur : à la première lecture, le panier local éventuel est fusionné puis vidé. */
export function useServerCart() {
  return useQuery({
    queryKey: ['cart'],
    enabled: Boolean(getAccessToken()),
    queryFn: async () => {
      if (lines.length) {
        const merged = await mergeCart(
          lines.map((l) => ({ productId: l.productId, qtyKg: l.qtyKg })),
        );
        clearLocalCart();
        return merged;
      }
      return getCart();
    },
    staleTime: 30_000,
  });
}

export function useSetCartItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, qtyKg }: { productId: string; qtyKg: number }) =>
      setCartItem(productId, qtyKg),
    onMutate: async ({ productId, qtyKg }) => {
      await qc.cancelQueries({ queryKey: ['cart'] });
      const prev = qc.getQueryData<CartDto>(['cart']);
      if (prev) {
        const ls = prev.lines
          .map((l) =>
            l.product.id === productId
              ? { ...l, qtyKg, lineTotal: Math.min(qtyKg, l.qtyAvailableKg) * l.product.pricePerKg }
              : l,
          )
          .filter((l) => l.qtyKg > 0);
        const subtotal = ls.reduce((n, l) => n + l.lineTotal, 0);
        const deliveryFee =
          prev.mode === 'delivery' && ls.length ? prev.summary.deliveryFee || 1500 : 0;
        qc.setQueryData<CartDto>(['cart'], {
          ...prev,
          lines: ls,
          summary: {
            subtotal,
            deliveryFee,
            total: subtotal + deliveryFee,
            itemCount: ls.reduce((n, l) => n + l.qtyKg, 0),
          },
        });
      }
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['cart'], ctx.prev),
    onSuccess: (data) => qc.setQueryData(['cart'], data),
  });
}

/** Compteur pour le badge de l'onglet Panier. */
export function useCartCount(): number {
  const local = useLocalCart();
  const server = useServerCart();
  return getAccessToken()
    ? (server.data?.summary.itemCount ?? 0)
    : local.reduce((n, l) => n + l.qtyKg, 0);
}
