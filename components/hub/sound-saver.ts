import type { SoundSettings } from '../../lib/accounts/preferences.ts';

/** `refused` is final (nothing to try again); `failed` may work later. */
export type SaveResult = 'saved' | 'refused' | 'failed';

// How long the volumes must rest before they are sent, so a drag across the
// slider is one request, and the waits before a failed save is sent again.
export const SAVE_DELAY = 600;
export const RETRY_DELAYS = [5_000, 30_000];

/**
 * Carries changed volumes and mutes to the account, apart from the settings
 * that wait for Save settings. It holds no React state: account-context.tsx
 * owns the settings on screen and asks `loaded` which side is newer when an
 * account's saved settings arrive.
 */
export function soundSaver(
  send: (sound: SoundSettings) => Promise<SaveResult>,
) {
  let unsaved: SoundSettings | undefined;
  let sending: SoundSettings | undefined;
  // Undefined until the first load: a change made before it still counts.
  let owner: string | null | undefined;
  let writable = false;
  // Changed where nothing can be saved: it holds until the document goes.
  let held = false;
  // Counts changes and finished saves. A load that began at another count
  // may carry volumes from before them.
  let version = 0;
  let retries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queue: Promise<unknown> = Promise.resolve();

  /** Run an account write after the ones before it, so none lands late. */
  function inOrder<T>(write: () => Promise<T>): Promise<T> {
    const result = queue.then(write);
    queue = result.catch(() => {});
    return result;
  }
  function schedule(delay: number) {
    clearTimeout(timer);
    timer = setTimeout(() => void inOrder(post), delay);
  }
  async function post() {
    const sound = unsaved;
    if (!sound || !writable || sending === sound) return;
    clearTimeout(timer);
    sending = sound;
    const result = await send(sound).catch((): SaveResult => 'failed');
    if (sending === sound) sending = undefined;
    // Changed again meanwhile: the newer volumes have their own timer.
    if (unsaved !== sound) return;
    if (result !== 'failed') {
      unsaved = undefined;
      version++;
    } else if (retries < RETRY_DELAYS.length) schedule(RETRY_DELAYS[retries++]);
  }
  return {
    inOrder,
    version: () => version,
    change(sound: SoundSettings) {
      version++;
      retries = 0;
      if (owner !== undefined && !writable) {
        held = true;
        return;
      }
      unsaved = sound;
      schedule(SAVE_DELAY);
    },
    /**
     * An account's settings arrived from a load that began at `began`; `id`
     * is null for a guest and `canSave` false where the account refuses
     * writes. True when the volumes on screen are newer than the loaded ones.
     */
    loaded(id: string | null, canSave: boolean, began: number) {
      if (owner !== undefined && owner !== id) {
        unsaved = undefined;
        held = false;
      }
      const newer =
        (owner === undefined || owner === id) &&
        (!!unsaved || held || version !== began);
      owner = id;
      writable = canSave;
      if (!canSave) unsaved = undefined;
      else if (unsaved && !sending) schedule(SAVE_DELAY);
      return newer;
    },
    /**
     * Send what is unsaved now, without waiting for a write under way: the
     * page may be going, and nothing after this moment is sure to run.
     */
    flush: () => void post(),
  };
}
