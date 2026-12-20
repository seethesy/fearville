import { UserError } from '../http/response.ts';
import type { DeathEffectId } from '@/lib/game/cosmetics';
export const HANDLE_COOLDOWN = 30 * 86400000;
export const defaultPreferences = {
  // Where nothing is saved the soundtrack is heard; a saved 0 stays 0.
  music: 40,
  sfx: 60,
  muteInBackground: true,
  reducedMotion: false,
  largerText: false,
  showOnline: true,
  showTips: true,
  // Stop phones auto-locking while seated at a table.
  keepAwake: true,
};
export type Preferences = typeof defaultPreferences;
export type ProfileDefaults = {
  lobbyName: string;
  avatar: string;
  deathEffect: DeathEffectId;
  settings: Preferences;
};
export function normalizePreferences(value: unknown): Preferences {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new UserError('Choose valid settings.');
  const source = value as Record<string, unknown>;
  const result = { ...defaultPreferences };
  for (const key of ['music', 'sfx'] as const) {
    if (source[key] === undefined) continue;
    if (
      typeof source[key] !== 'number' ||
      !Number.isFinite(source[key]) ||
      source[key] < 0 ||
      source[key] > 100
    )
      throw new UserError('Volume must be between 0 and 100.');
    result[key] = Math.round(source[key]);
  }
  for (const key of [
    'muteInBackground',
    'reducedMotion',
    'largerText',
    'showOnline',
    'showTips',
    'keepAwake',
  ] as const) {
    if (source[key] === undefined) continue;
    if (typeof source[key] !== 'boolean')
      throw new UserError('Choose valid settings.');
    result[key] = source[key];
  }
  return result;
}
