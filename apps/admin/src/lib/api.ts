import { getToken, setToken } from './session';

/** En dev, Vite proxifie /api vers l'API ; en staging/prod, VITE_API_URL est défini. */
const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '/api';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: { error?: string; [k: string]: unknown } | null,
  ) {
    super(body?.error ?? `API ${status}`);
  }
}

type Init = Omit<RequestInit, 'body'> & { json?: unknown; token?: string | null };

/** Appel JSON avec le jeton de l'équipe. Un 401 ferme la session : retour à la connexion. */
export async function api<T>(path: string, init: Init = {}): Promise<T> {
  const { json, token = getToken(), ...rest } = init;
  const res = await fetch(`${BASE}${path}`, {
    ...rest,
    method: rest.method ?? (json !== undefined ? 'POST' : 'GET'),
    headers: {
      ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(rest.headers ?? {}),
    },
    ...(json !== undefined ? { body: JSON.stringify(json) } : {}),
  });
  const body = res.status === 204 ? null : await res.json().catch(() => null);
  if (res.status === 401 && token && !path.startsWith('/v1/auth/')) setToken(null);
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}

/** Image protégée (pièce KYC) : récupérée avec le jeton, affichée par une URL locale. */
export async function protectedImage(path: string): Promise<string> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { Authorization: `Bearer ${getToken() ?? ''}` },
  });
  if (!res.ok) throw new ApiError(res.status, null);
  return URL.createObjectURL(await res.blob());
}

/** Fichier protégé (reçu PDF) : téléchargé avec le jeton puis enregistré sous son nom. */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { Authorization: `Bearer ${getToken() ?? ''}` },
  });
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
  const name =
    /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
