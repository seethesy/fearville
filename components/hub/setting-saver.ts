/** How long a save may take before its control goes back, in ms. */
export const SAVE_LIMIT = 15_000;

/**
 * Saves settings one at a time, each the moment it changes. A changed setting
 * shows its new value at once. Changes made while its save is under
 * way wait for it and only the last one is sent, so the last value chosen is
 * the one kept. A save that fails shows the saved value again.
 *
 * It holds no React state: its owner keeps the settings on screen, and asks
 * `over` which side is newer when saved settings arrive.
 */
export function settingSaver<T extends object>(
  send: (part: Partial<T>) => Promise<unknown>,
) {
  type Value = T[keyof T];
  type Entry = {
    /** What the account holds, as far as this page knows. */
    saved: Value;
    savedAt: number;
    wanted: Value;
    show: (part: Partial<T>) => void;
    sent?: Value;
    running?: Promise<void>;
  };
  const entries = new Map<keyof T, Entry>();
  // Counts finished saves. Settings read from an earlier count may be older
  // than one saved since.
  let version = 0;
  const only = (key: keyof T, value: Value) =>
    ({ [key]: value }) as unknown as Partial<T>;

  async function run(key: keyof T, entry: Entry) {
    for (;;) {
      const value = entry.wanted;
      let failure: { reason: unknown } | undefined;
      entry.sent = value;
      try {
        await send(only(key, value));
        entry.saved = value;
        entry.savedAt = ++version;
      } catch (reason) {
        failure = { reason };
      }
      // Another account is signed in: this change was not made on it.
      if (entries.get(key) !== entry) return;
      if (entry.wanted !== value) continue;
      entry.running = undefined;
      if (!failure) return;
      entry.wanted = entry.saved;
      entry.show(only(key, entry.saved));
      throw failure.reason;
    }
  }
  return {
    version: () => version,
    /**
     * Show and save a value; `shown` is the one on screen before it, and
     * `show` puts a value there. Resolves once the last value chosen is
     * saved, and rejects with the reason when the control went back.
     */
    change<K extends keyof T>(
      key: K,
      value: T[K],
      shown: T[K],
      show: (part: Partial<T>) => void,
    ) {
      let entry = entries.get(key);
      if (!entry) {
        entry = { saved: shown, savedAt: 0, wanted: value, show };
        entries.set(key, entry);
      }
      entry.wanted = value;
      entry.show = show;
      show(only(key, value));
      return (entry.running ??= run(key, entry));
    },
    /**
     * Settings read from the account, with the values changed here since the
     * read began (`began` is the `version` at that moment) laid over them.
     */
    over(loaded: T, began: number): T {
      const result = { ...loaded };
      for (const [key, entry] of entries) {
        if (entry.savedAt <= began) entry.saved = loaded[key];
        result[key] = entry.running ? entry.wanted : entry.saved;
      }
      return result;
    },
    /** Forget every change: the settings are another account's. */
    reset: () => entries.clear(),
    /**
     * Send the values still waiting for an earlier save. The page may be
     * going, and nothing after this moment is sure to run.
     */
    flush: () => {
      for (const [key, entry] of entries)
        if (entry.running && entry.wanted !== entry.sent) {
          entry.sent = entry.wanted;
          void send(only(key, entry.wanted)).catch(() => {});
        }
    },
  };
}

/** Why a change went back, in words for the line beside its control. */
export function whyNotSaved(reason: unknown) {
  // The server's reason comes as a plain Error; a lost connection, a time
  // limit and an unreadable answer throw the browser's own kinds and words.
  return reason instanceof Error && reason.name === 'Error'
    ? reason.message
    : 'Not saved. Check your connection and try again.';
}
