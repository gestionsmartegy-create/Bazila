import type { DeliveryQuote } from '@bazila/shared';
import { api } from './api.js';
import type { ProductCard } from './catalog-api.js';
import { getAccessToken } from './session.js';

const auth = () => ({ Authorization: `Bearer ${getAccessToken() ?? ''}` });

export interface AddressDto {
  id: string;
  label: string;
  type: 'home' | 'office' | 'warehouse' | 'other';
  line: string;
  landmark: string | null;
  lat: number | null;
  lng: number | null;
  /** Région et département : déterminent la zone de livraison. Null sur une ancienne adresse. */
  region: string | null;
  department: string | null;
  contactPhone: string | null;
  isDefault: boolean;
}
export type AddressInput = Omit<AddressDto, 'id' | 'isDefault'> & { isDefault?: boolean };
export interface KioskDto {
  id: string;
  name: string;
  address: string;
  commune: string | null;
  region: string | null;
  lat: number;
  lng: number;
  openingHours: string;
  phone: string | null;
  distanceKm: number | null;
}
export interface CartLineDto {
  product: ProductCard;
  qtyKg: number;
  qtyAvailableKg: number;
  capped: boolean;
  unitPricePerKg: number;
  negotiated: boolean;
  negotiatedUntil: string | null;
  lineTotal: number;
}
export interface CartDto {
  mode: 'delivery' | 'pickup';
  address: AddressDto | null;
  kiosk: KioskDto | null;
  lines: CartLineDto[];
  unavailable: string[];
  /** Livraison par zone ; null en retrait, panier vide ou sans adresse. */
  delivery: DeliveryQuote | null;
  summary: { subtotal: number; deliveryFee: number; total: number; itemCount: number };
  deliveryDelay: string;
  pickupDelay: string;
}

export const getCart = () => api<CartDto>('/v1/me/cart', { headers: auth() });
export const setCartItem = (productId: string, qtyKg: number) =>
  api<CartDto>(`/v1/me/cart/items/${productId}`, {
    method: 'PUT',
    json: { qtyKg },
    headers: auth(),
  });
export const mergeCart = (items: { productId: string; qtyKg: number }[]) =>
  api<CartDto>('/v1/me/cart/merge', { json: { items }, headers: auth() });
export const patchCart = (patch: {
  mode?: 'delivery' | 'pickup';
  addressId?: string | null;
  kioskId?: string | null;
}) => api<CartDto>('/v1/me/cart', { method: 'PATCH', json: patch, headers: auth() });
export const clearServerCart = () =>
  api<null>('/v1/me/cart', { method: 'DELETE', headers: auth() });

export const getKiosks = (pos?: { lat: number; lng: number }) =>
  api<{ items: KioskDto[] }>(`/v1/kiosks${pos ? `?lat=${pos.lat}&lng=${pos.lng}` : ''}`).then(
    (r) => r.items,
  );

export const getAddresses = () =>
  api<{ items: AddressDto[] }>('/v1/me/addresses', { headers: auth() }).then((r) => r.items);
export const createAddress = (a: AddressInput) =>
  api<AddressDto>('/v1/me/addresses', { json: a, headers: auth() });
export const updateAddress = (id: string, a: Partial<AddressInput>) =>
  api<AddressDto>(`/v1/me/addresses/${id}`, { method: 'PATCH', json: a, headers: auth() });
export const deleteAddress = (id: string) =>
  api<null>(`/v1/me/addresses/${id}`, { method: 'DELETE', headers: auth() });
export const setDefaultAddress = (id: string) =>
  api<null>(`/v1/me/addresses/${id}/default`, { method: 'POST', headers: auth() });
