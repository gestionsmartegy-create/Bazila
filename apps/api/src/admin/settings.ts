import { DEFAULT_SETTINGS, PlatformSettings } from '@bazila/shared';
import type { AdminRepo } from './repo.js';

/**
 * US-ADM-006 · Valeur courante des règles métier : défauts du code surchargés par `platform_settings`.
 * Cache 60 s pour éviter une requête par appel ; invalidé à chaque écriture.
 */
export class SettingsService {
  private cache: { at: number; value: PlatformSettings } | null = null;
  constructor(private readonly repo: AdminRepo | null) {}
  async get(): Promise<PlatformSettings> {
    if (this.cache && Date.now() - this.cache.at < 60_000) return this.cache.value;
    const overrides = this.repo ? await this.repo.getSettings() : {};
    const parsed = PlatformSettings.safeParse({ ...DEFAULT_SETTINGS, ...overrides });
    const value = parsed.success ? parsed.data : DEFAULT_SETTINGS;
    this.cache = { at: Date.now(), value };
    return value;
  }
  async set(patch: Partial<PlatformSettings>, adminId: string): Promise<PlatformSettings> {
    if (this.repo) await this.repo.setSettings(patch, adminId);
    this.cache = null;
    return this.get();
  }
}
