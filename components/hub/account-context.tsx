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
import { keepDeviceSound, withDeviceSound } from './device-sound';
import { preloadSounds } from './sound';
import { soundSaver, type SaveResult } from './sound-saver';
import { motionSwitchedOff } from '@/lib/motion';

export async function accountAction(body: Record<string, unknown>) {
  const r = await fetch('/api/accounts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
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
const Context = createContext<{
  state: AccountView | null;
  error: string;
  refresh: () => Promise<void>;
  preferences: Preferences;
  /** Show settings that are not saved yet. The volumes and mutes stay. */
  preview: (settings: Preferences) => void;
  /** Change the volumes or mutes: heard at once and kept by themselves. */
  changeSound: (change: (settings: Preferences) => Preferences) => void;
  /** Save every setting to the account, in order with the volumes. */
  savePreferences: (settings: Preferences) => Promise<void>;
}>({
  state: null,
  error: '',
  refresh: async () => {},
  preferences: defaultPreferences,
  preview: () => {},
  changeSound: () => {},
  savePreferences: async () => {},
});
export const useAccount = () => useContext(Context);
export function AccountProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AccountView | null>(null);
  const [error, setError] = useState('');
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [saver] = useState(() => soundSaver(sendSound));
  // The settings as last set, for changes that arrive between two renders.
  const latest = useRef(defaultPreferences);
  // Counts settings changed or saved here, and orders the reads: a read that
  // began before a change must not undo it, nor an earlier read a later one.
  const touched = useRef(0);
  const reads = useRef({ asked: 0, shown: 0 });
  const owner = useRef<string | null | undefined>(undefined);
  const apply = useCallback((settings: Preferences) => {
    latest.current = settings;
    setPreferences(settings);
  }, []);
  const preview = useCallback(
    (settings: Preferences) => {
      touched.current++;
      apply({ ...settings, ...soundSettings(latest.current) });
    },
    [apply],
  );
  const changeSound = useCallback(
    (change: (settings: Preferences) => Preferences) => {
      const next = change(latest.current);
      apply(next);
      // Not left to the effect below, so a cue played now follows it.
      setAudioPreferences(next);
      saver.change(soundSettings(next));
    },
    [apply, saver],
  );
  const savePreferences = useCallback(
    async (settings: Preferences) => {
      await saver.inOrder(() =>
        accountAction({ action: 'preferences', settings }),
      );
      touched.current++;
    },
    [saver],
  );
  const refresh = useCallback(async () => {
    const began = saver.version();
    const before = touched.current;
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
        (data.account ? defaultPreferences : withDeviceSound());
      // An admin, and an account an admin browses as, take no writes.
      const canSave =
        !!data.account && data.account.role !== 'admin' && !data.adminView;
      const id = data.account?.id ?? null;
      const same = owner.current === undefined || owner.current === id;
      owner.current = id;
      const newer = saver.loaded(id, canSave, began);
      apply({
        ...(same && touched.current !== before ? latest.current : loaded),
        ...soundSettings(newer ? latest.current : loaded),
      });
    } catch (e) {
      if (read > reads.current.shown)
        setError(e instanceof Error ? e.message : 'Connection failed.');
    }
  }, [apply, saver]);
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
    // Until the account answers these are the defaults, not the viewer's own.
    setAudioPreferences(preferences, loaded);
    preloadSounds();
  }, [preferences, loaded]);
  // A volume changed just before the page is hidden or left is sent then, and
  // one that could not be sent goes once the connection is back.
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) saver.flush();
    };
    window.addEventListener('pagehide', saver.flush);
    window.addEventListener('online', saver.flush);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', saver.flush);
      window.removeEventListener('online', saver.flush);
      document.removeEventListener('visibilitychange', hidden);
      saver.flush();
    };
  }, [saver]);
  // Signed out, the volumes and mutes are kept on this device.
  const guest = !!state && !state.account;
  useEffect(() => {
    if (guest) keepDeviceSound(preferences);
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
    const ping = () => {
      void fetch('/api/accounts/presence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ online: !document.hidden }),
        keepalive: true,
      }).catch(() => {});
    };
    ping();
    const timer = setInterval(ping, 45000);
    document.addEventListener('visibilitychange', ping);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', ping);
    };
  }, [accountId]);
  return (
    <Context.Provider
      value={{
        state,
        error,
        refresh,
        preferences,
        preview,
        changeSound,
        savePreferences,
      }}
    >
      {children}
    </Context.Provider>
  );
}
