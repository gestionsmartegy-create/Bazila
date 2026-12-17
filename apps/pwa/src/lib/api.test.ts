import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from './api.js';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('api', () => {
  it('abandonne une requête sans réponse après le délai', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) =>
            init.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
          ),
      ),
    );
    const p = api('/v1/auth/session', { timeoutMs: 5_000 });
    const assertion = expect(p).rejects.toThrow('aborted');
    await vi.advanceTimersByTimeAsync(5_000);
    await assertion;
  });

  it('renvoie le corps JSON quand la réponse arrive à temps', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );
    await expect(api('/v1/health')).resolves.toEqual({ ok: true });
  });
});
