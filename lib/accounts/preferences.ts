import { UserError } from '../http/response.ts';
import type { DeathEffectId } from '@/lib/game/cosmetics';
export const HANDLE_COOLDOWN = 30 * 86400000;
export const defaultPreferences = {
  // Where nothing is saved the soundtrack is heard; a saved 0 stays 0.
  music: 40,
  sfx: 60,
  // Silent without losing the volume. Settings saved without them are unmuted.
  musicMuted: false,
  sfxMuted: false,
  muteInBackground: true,
  reducedMotion: false,
  largerText: false,
  showOnline: true,
  showTips: true,
  // Stop phones auto-locking while seated at a table.
  keepAwake: true,
};
export type Preferences = typeof defaultPreferences;
/** The two kinds of sound, each with its own volume and mute. */
export type SoundKind = 'music' | 'sfx';
const MUTE = { music: 'musicMuted', sfx: 'sfxMuted' } as const;
export const soundMuted = (settings: Preferences, kind: SoundKind) =>
  settings[MUTE[kind]];
/** The volume a kind sounds at, 0 to 100: 0 while it is muted. */
export const audibleVolume = (settings: Preferences, kind: SoundKind) =>
  soundMuted(settings, kind) ? 0 : settings[kind];
/** Mute or unmute a kind; its volume stays. */
export const withMute = (
  settings: Preferences,
  kind: SoundKind,
  muted: boolean,
): Preferences => ({ ...settings, [MUTE[kind]]: muted });
/** Set a kind's volume, which also unmutes it. */
export const withVolume = (
  settings: Preferences,
  kind: SoundKind,
  volume: number,
): Preferences => ({ ...settings, [kind]: volume, [MUTE[kind]]: false });

/** The volumes and mutes alone: what a signed-out device keeps. */
export type SoundSettings = Pick<
  Preferences,
  'music' | 'sfx' | 'musicMuted' | 'sfxMuted'
>;
export const soundSettings = ({
  music,
  sfx,
  musicMuted,
  sfxMuted,
}: Preferences): SoundSettings => ({ music, sfx, musicMuted, sfxMuted });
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
    'musicMuted',
    'sfxMuted',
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

/** The volumes and mutes a request names, checked; it may name some of them. */
export function normalizeSound(value: unknown): Partial<SoundSettings> {
  const checked = soundSettings(normalizePreferences(value));
  const named = Object.entries(checked).filter(
    ([key]) => (value as Record<string, unknown>)[key] !== undefined,
  );
  if (!named.length) throw new UserError('Choose valid settings.');
  return Object.fromEntries(named);
}
