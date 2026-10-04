import type { FastifyInstance, RouteOptions } from 'fastify';

/** Marqueur posé sur nos gardes d'authentification pour l'inventaire des routes. */
export const AUTH_GUARD = Symbol.for('bazila.authGuard');
export function markGuard<T extends (...a: never[]) => unknown>(
  fn: T,
  kind: 'access' | 'onboarding',
): T {
  Object.defineProperty(fn, AUTH_GUARD, { value: kind });
  return fn;
}

export interface RouteInfo {
  method: string;
  url: string;
  /** 'access' | 'onboarding' si un garde est présent, sinon null. */
  guard: 'access' | 'onboarding' | null;
}

type PreValidation = NonNullable<RouteOptions['preValidation']>;
type PreHandler = NonNullable<RouteOptions['preHandler']>;

const guardKind = (h: unknown): RouteInfo['guard'] =>
  ((h as Record<symbol, unknown>)[AUTH_GUARD] as RouteInfo['guard'] | undefined) ?? null;

/**
 * Enregistre chaque route déclarée avec son garde (exploité par le test de sécurité) et déplace les gardes
 * en `preValidation` : l'authentification s'exécute avant la validation du corps, donc un appel non
 * authentifié reçoit 401 et jamais 400 (pas de fuite du schéma attendu).
 */
export function installRouteInventory(app: FastifyInstance): RouteInfo[] {
  const inventory: RouteInfo[] = [];
  app.addHook('onRoute', (r: RouteOptions) => {
    const handlers = ([] as unknown[]).concat(r.preHandler ?? []);
    const guards = handlers.filter((h) => guardKind(h));
    const guard = guards.length ? guardKind(guards[0]) : null;
    if (guards.length) {
      r.preValidation = ([] as unknown[]).concat(r.preValidation ?? [], guards) as PreValidation;
      const rest = handlers.filter((h) => !guardKind(h));
      if (rest.length) r.preHandler = rest as PreHandler;
      else delete r.preHandler;
    }
    for (const method of ([] as string[]).concat(r.method)) {
      if (method !== 'HEAD' && method !== 'OPTIONS') inventory.push({ method, url: r.url, guard });
    }
  });
  return inventory;
}
