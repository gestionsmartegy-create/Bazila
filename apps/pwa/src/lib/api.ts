import { nativeDeviceToken } from './platform.js';

/** Client HTTP minimal. En dev, Vite proxifie /api vers l'API ; en staging/prod, VITE_API_URL est défini. */
const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '/api';
/** Base de l'API (préfixe proxy en dev, URL absolue en staging/prod). */
export const base = () => BASE;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(`API ${status}`);
  }
}

/** Délai max d'une requête : un réseau qui ne répond pas ne doit jamais figer un écran. */
export const REQUEST_TIMEOUT_MS = 20_000;

export async function api<T>(
  path: string,
  init?: RequestInit & { json?: unknown; timeoutMs?: number },
): Promise<T> {
  const { json, timeoutMs = REQUEST_TIMEOUT_MS, ...rest } = init ?? {};
  const device = nativeDeviceToken();
  const req: RequestInit = {
    ...rest,
    method: rest.method ?? (json !== undefined ? 'POST' : 'GET'),
    headers: {
      ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(device ? { 'X-Bazila-Device': device } : {}),
      ...(rest.headers ?? {}),
    },
    credentials: 'include',
  };
  if (json !== undefined) req.body = JSON.stringify(json);
  // AbortController plutôt qu'AbortSignal.timeout : ce dernier manque aux WebView iOS < 16.
  const ctrl = rest.signal ? null : new AbortController();
  if (ctrl) req.signal = ctrl.signal;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : undefined;
  try {
    const res = await fetch(`${BASE}${path}`, req);
    const body: unknown = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) throw new ApiError(res.status, body);
    return body as T;
  } finally {
    clearTimeout(timer);
  }
}
