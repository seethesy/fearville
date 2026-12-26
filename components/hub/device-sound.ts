import {
  defaultPreferences,
  normalizePreferences,
  soundSettings,
  type Preferences,
} from '../../lib/accounts/preferences.ts';

// A signed-out player's volumes and mutes, kept on this device. A signed-in
// player's are kept on the account instead (lib/accounts/profile.ts).
const KEY = 'fearville-sound-settings';

/** The default settings with the volumes and mutes this device kept. */
export function withDeviceSound(): Preferences {
  try {
    const kept = globalThis.localStorage?.getItem(KEY);
    if (kept) return normalizePreferences(JSON.parse(kept));
  } catch {
    /* Unreadable or refused storage: the defaults. */
  }
  return { ...defaultPreferences };
}

export function keepDeviceSound(settings: Preferences) {
  try {
    globalThis.localStorage?.setItem(
      KEY,
      JSON.stringify(soundSettings(settings)),
    );
  } catch {
    /* Kept for this page only. */
  }
}
