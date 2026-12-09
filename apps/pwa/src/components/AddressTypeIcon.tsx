import { Building2, House, MapPin, Warehouse } from 'lucide-react';
import type { AddressDto } from '../lib/cart-api.js';

const ICON = { home: House, office: Building2, warehouse: Warehouse, other: MapPin } as const;

/** Icône au trait du type d'adresse (maison, bureau, entrepôt, autre). */
export function AddressTypeIcon({ type, size = 20 }: { type: AddressDto['type']; size?: number }) {
  const Icon = ICON[type] ?? MapPin;
  return (
    <Icon size={size} strokeWidth={1.75} className="shrink-0 text-ink-secondary" aria-hidden />
  );
}
