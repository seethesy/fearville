import {
  defaultPreferences,
  normalizePreferences,
  type Preferences,
} from '../../lib/accounts/preferences.ts';

// A signed-out player's settings, kept on this device. A signed-in player's
// are kept on the account instead (lib/accounts/profile.ts).
const KEY = 'fearville-sound-settings';
const OWN_KEYS = {
  showTips: 'fearville:role-tips:account',
  keepAwake: 'fearville:keep-awake',
} as const;
// What a device that refuses storage was last given: kept for this page.
let unkept: Preferences | undefined;

/** The default settings with the ones this device kept. */
export function deviceSettings(): Preferences {
  if (unkept) return unkept;
  try {
    const storage = globalThis.localStorage;
    const kept = storage?.getItem(KEY);
    const settings = kept
      ? normalizePreferences(JSON.parse(kept))
      : { ...defaultPreferences };
    for (const key of ['showTips', 'keepAwake'] as const)
      settings[key] = storage?.getItem(OWN_KEYS[key]) !== 'false';
    return settings;
  } catch {
    /* Unreadable or refused storage: the defaults. */
  }
  return { ...defaultPreferences };
}

export function keepDeviceSettings(settings: Preferences) {
  const { showTips, keepAwake, showOnline: _account, ...rest } = settings;
  try {
    const storage = globalThis.localStorage;
    storage?.setItem(KEY, JSON.stringify(rest));
    storage?.setItem(OWN_KEYS.showTips, String(showTips));
    storage?.setItem(OWN_KEYS.keepAwake, String(keepAwake));
    unkept = undefined;
  } catch {
    unkept = settings;
  }
}
