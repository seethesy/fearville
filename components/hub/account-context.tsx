'use client';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { AccountView } from '@/components/account-panel';
import {
  defaultPreferences,
  soundSettings,
  type Preferences,
  type SoundSettings,
} from '@/lib/accounts/preferences';
import { setAudioPreferences } from './audio';
import { deviceSettings, keepDeviceSettings } from './device-settings';
import { usePrivacyStore, type PrivacyStore } from './privacy-store';
import { SAVE_LIMIT, settingSaver } from './setting-saver';
import { preloadSounds } from './sound';
import { soundSaver, type SaveResult } from './sound-saver';
import { motionSwitchedOff } from '@/lib/motion';
import { allowHaptics } from '@/lib/native/bridge';

export async function accountAction(
  body: Record<string, unknown>,
  request: RequestInit = {},
) {
  const r = await fetch('/api/accounts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    ...request,
  });
  const data = (await r.json()) as AccountView & { error?: string };
  if (!r.ok) throw Error(data.error || 'Unable to update your account.');
  return data as AccountView;
}
/** The volumes and mutes alone; `keepalive` lets it outlive the page. */
async function sendSound(sound: SoundSettings): Promise<SaveResult> {
  const r = await fetch('/api/accounts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'sound', sound }),
    keepalive: true,
  });
  if (r.ok) return 'saved';
  // Refused for good (signed out, not allowed), unlike a limit or an outage.
  return r.status < 500 && r.status !== 429 ? 'refused' : 'failed';
}
/** The settings that are on or off, each saved by itself. */
export type SwitchSetting = Exclude<keyof Preferences, keyof SoundSettings>;
const Context = createContext<{
  state: AccountView | null;
  error: string;
  refresh: () => Promise<void>;
  preferences: Preferences;
  /**
   * Turn a setting on or off: seen at once, and saved by itself on the
   * account, or on this device for a guest. Rejects with the reason when it
   * could not be saved and went back.
   */
  changeSetting: (key: SwitchSetting, on: boolean) => Promise<void>;
  /** Change the volumes or mutes: heard at once and kept by themselves. */
  changeSound: (change: (settings: Preferences) => Preferences) => void;
  privacy: PrivacyStore;
}>({
  state: null,
  error: '',
  refresh: async () => {},
  preferences: defaultPreferences,
  changeSetting: async () => {},
  changeSound: () => {},
  privacy: {
    choices: null,
    load: async () => {},
    change: async () => {},
    reset: () => {},
    flush: () => {},
  },
});
export const useAccount = () => useContext(Context);
export function AccountProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AccountView | null>(null);
  const [error, setError] = useState('');
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [sound] = useState(() => soundSaver(sendSound));
  // The settings as last set, for changes that arrive between two renders.
  const latest = useRef(defaultPreferences);
  // Orders the reads: an earlier one must not undo a later one.
  const reads = useRef({ asked: 0, shown: 0 });
  const owner = useRef<string | null | undefined>(undefined);
  const apply = useCallback((settings: Preferences) => {
    latest.current = settings;
    setPreferences(settings);
  }, []);
  const [saver] = useState(() =>
    settingSaver<Preferences>((settings) =>
      accountAction(
        { action: 'settings', settings },
        { keepalive: true, signal: AbortSignal.timeout(SAVE_LIMIT) },
      ),
    ),
  );
  const privacy = usePrivacyStore();
  const { reset: resetPrivacy, flush: flushPrivacy } = privacy;
  const changeSetting = useCallback(
    async (key: SwitchSetting, on: boolean) => {
      const show = (part: Partial<Preferences>) =>
        apply({ ...latest.current, ...part });
      if (owner.current) await saver.change(key, on, latest.current[key], show);
      // Signed out: the effect below keeps it on this device.
      else show({ [key]: on });
    },
    [apply, saver],
  );
  const changeSound = useCallback(
    (change: (settings: Preferences) => Preferences) => {
      const next = change(latest.current);
      apply(next);
      // Not left to the effect below, so a cue played now follows it.
      setAudioPreferences(next);
      sound.change(soundSettings(next));
    },
    [apply, sound],
  );
  const refresh = useCallback(async () => {
    const began = { sound: sound.version(), settings: saver.version() };
    const read = ++reads.current.asked;
    try {
      const r = await fetch('/api/accounts', { cache: 'no-store' });
      if (!r.ok) {
        const failure = (await r.json()) as { error?: string };
        throw Error(
          failure.error || 'Account service is unavailable. Please try again.',
        );
      }
      const data = (await r.json()) as AccountView;
      if (read < reads.current.shown) return;
      reads.current.shown = read;
      setState(data);
      setError('');
      const loaded =
        data.profile?.settings ??
        (data.account ? defaultPreferences : deviceSettings());
      // An admin, and an account an admin browses as, take no writes.
      const canSave =
        !!data.account && data.account.role !== 'admin' && !data.adminView;
      const id = data.account?.id ?? null;
      if (owner.current !== id) {
        saver.reset();
        resetPrivacy();
      }
      owner.current = id;
      const newer = sound.loaded(id, canSave, began.sound);
      apply({
        ...saver.over(loaded, began.settings),
        ...soundSettings(newer ? latest.current : loaded),
      });
    } catch (e) {
      if (read > reads.current.shown)
        setError(e instanceof Error ? e.message : 'Connection failed.');
    }
  }, [apply, resetPrivacy, saver, sound]);
  useEffect(() => {
    const timer = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(timer);
  }, [refresh]);
  const loaded = !!state;
  useEffect(() => {
    document.documentElement.classList.toggle(
      'reduce-motion',
      preferences.reducedMotion,
    );
    document.documentElement.classList.toggle(
      'larger-text',
      preferences.largerText,
    );
    allowHaptics(preferences.vibration);
    // Until the account answers these are the defaults, not the viewer's own.
    setAudioPreferences(preferences, loaded);
    preloadSounds();
  }, [preferences, loaded]);
  // A volume changed just before the page is hidden or left is sent then, and
  // one that could not be sent goes once the connection is back.
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) sound.flush();
    };
    window.addEventListener('pagehide', sound.flush);
    window.addEventListener('online', sound.flush);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', sound.flush);
      window.removeEventListener('online', sound.flush);
      document.removeEventListener('visibilitychange', hidden);
      sound.flush();
    };
  }, [sound]);
  // So is the last of several quick changes to one of the other settings.
  useEffect(() => {
    const leave = () => {
      saver.flush();
      flushPrivacy();
    };
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, [flushPrivacy, saver]);
  // Signed out, the settings are kept on this device.
  const guest = !!state && !state.account;
  useEffect(() => {
    if (guest) keepDeviceSettings(preferences);
  }, [guest, preferences]);
  // Animations switched off for this browser (the browser tests) stop the
  // CSS ones too: motion.css zeroes its durations under this attribute.
  useEffect(() => {
    if (motionSwitchedOff())
      document.documentElement.dataset.reducedMotion = 'true';
  }, []);
  const accountId = state?.account?.id;
  useEffect(() => {
    if (!accountId) return;
    // Back can revive an older document after sign-out. Keep its private
    // content out of view until a fresh load checks the session again.
    const hide = (event: PageTransitionEvent) => {
      if (event.persisted) document.body.hidden = true;
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted && document.body.hidden) location.reload();
    };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
    };
  }, [accountId]);
  useEffect(() => {
    if (!accountId) return;
    const say = () => {
      void fetch('/api/accounts/presence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ online: !document.hidden }),
        keepalive: true,
      }).catch(() => {});
    };
    // A hidden page has said once that it left: another device may be in use.
    const ping = () => {
      if (!document.hidden) say();
    };
    ping();
    const timer = setInterval(ping, 45000);
    document.addEventListener('visibilitychange', say);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', say);
    };
  }, [accountId]);
  return (
    <Context.Provider
      value={{
        state,
        error,
        refresh,
        preferences,
        changeSetting,
        changeSound,
        privacy,
      }}
    >
      {children}
    </Context.Provider>
  );
}
