import { useSyncExternalStore } from 'react';
import type { CatalogFilters } from '../lib/catalog-api.js';

/** Filtres de recherche conservés pendant la session (US-ACH-002). */
const KEY = 'bazila.filters';
let filters: CatalogFilters = (() => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as CatalogFilters;
  } catch {
    return {};
  }
})();
const listeners = new Set<() => void>();
export function setFilters(next: CatalogFilters) {
  filters = next;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}
export const useFilters = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => filters,
    () => filters,
  );
export const activeFilterCount = (f: CatalogFilters) =>
  (f.categories?.length ? 1 : 0) +
  (f.priceMin !== undefined || f.priceMax !== undefined ? 1 : 0) +
  (f.minQtyKg ? 1 : 0) +
  (f.regions?.length ? 1 : 0) +
  ['certifiedOnly', 'delivery', 'pickup', 'availableNow'].filter(
    (k) => f[k as keyof CatalogFilters],
  ).length;
