'use client';
import { useCallback, useMemo, useRef, useState } from 'react';
import { load, social } from '@/components/social/api';
import type { Privacy } from '@/lib/social/privacy-options';
import { SAVE_LIMIT, settingSaver } from './setting-saver';

export type PrivacyStore = {
  /** Null until `load` has read them. */
  choices: Privacy | null;
  load: () => Promise<void>;
  /** Seen at once and saved by itself; rejects when it went back. */
  change: <K extends keyof Privacy>(key: K, value: Privacy[K]) => Promise<void>;
  /** Another account is signed in. */
  reset: () => void;
  flush: () => void;
};

/**
 * The signed-in player's privacy choices, kept above the pages so that a
 * dialog closed during a save and opened again shows what was chosen.
 */
export function usePrivacyStore(): PrivacyStore {
  const [choices, setChoices] = useState<Privacy | null>(null);
  const latest = useRef<Privacy | null>(null);
  // A read for the account before this one is dropped.
  const account = useRef(0);
  const show = useCallback((next: Privacy | null) => {
    latest.current = next;
    setChoices(next);
  }, []);
  const [saver] = useState(() =>
    settingSaver<Privacy>((privacy) =>
      social(
        { action: 'privacy', privacy },
        { keepalive: true, signal: AbortSignal.timeout(SAVE_LIMIT) },
      ),
    ),
  );
  const read = useCallback(async () => {
    const began = saver.version();
    const whose = account.current;
    const { privacy } = await load<{ privacy: Privacy }>('/api/social');
    if (whose === account.current) show(saver.over(privacy, began));
  }, [saver, show]);
  const change = useCallback<PrivacyStore['change']>(
    async (key, value) => {
      const shown = latest.current;
      if (shown)
        await saver.change(key, value, shown[key], (part) => {
          if (latest.current) show({ ...latest.current, ...part });
        });
    },
    [saver, show],
  );
  const reset = useCallback(() => {
    account.current++;
    saver.reset();
    show(null);
  }, [saver, show]);
  return useMemo(
    () => ({ choices, load: read, change, reset, flush: saver.flush }),
    [choices, read, change, reset, saver],
  );
}
