import {
  audibleVolume,
  defaultPreferences,
  type Preferences,
  type SoundKind,
} from '../../lib/accounts/preferences.ts';

// The app's one audio context and the settings every sound follows: the
// Music and Effects volumes, their mutes and mute in background. Event sounds play
// through ./sound.ts and the soundtrack through ./music.ts.

let preferences = defaultPreferences;
// Until the account has loaded, `preferences` holds the defaults, which may
// not be what the viewer saved.
let known = false;
let context: AudioContext | undefined;
// The viewer has tapped, clicked or pressed a key on this page, so the
// browser lets sound start. Before that no audio context is made: making
// one would only log the browser's autoplay warning.
let activated = false;
const ready = new Set<(context: AudioContext) => void>();
const changes = new Set<() => void>();

/** The settings sounds follow now. */
export function audioPreferences() {
  return preferences;
}

/** The settings are the viewer's own, not the defaults the page opens with. */
export function audioSettingsKnown() {
  return known;
}

/** The gain a kind sounds at now, 0 to 1: 0 at volume 0 and while muted. */
export function soundLevel(kind: SoundKind) {
  return audibleVolume(preferences, kind) / 100;
}

/** Hidden with mute in background on: no sound may play. */
export function audioMuted() {
  return (
    typeof document !== 'undefined' &&
    document.hidden &&
    preferences.muteInBackground
  );
}

/** The browser lets this page start sound (a tap, click or key came first). */
export function audioActivated() {
  if (activated) return true;
  const nav = globalThis.navigator as
    | (Navigator & { userActivation?: { hasBeenActive?: boolean } })
    | undefined;
  return !!nav?.userActivation?.hasBeenActive;
}

/**
 * The shared audio context, or undefined before the first gesture and
 * where Web Audio is missing or refuses (a locked-down browser). Sound is
 * optional: nothing here may throw into the code that asked for it.
 */
export function audioContext() {
  if (context) return context;
  if (!audioActivated()) return undefined;
  try {
    context = new AudioContext();
  } catch {
    context = undefined;
    return undefined;
  }
  for (const listener of ready) listener(context);
  return context;
}

/** Calls `listener` once the audio context exists (at once if it does). */
export function whenAudioReady(listener: (context: AudioContext) => void) {
  ready.add(listener);
  if (context) listener(context);
}

/**
 * Ask a suspended or interrupted context to run again. Resolves true once
 * it runs; false when the browser still refuses.
 */
export function resumeAudio(): Promise<boolean> {
  const current = context;
  if (!current) return Promise.resolve(false);
  if (current.state === 'running') return Promise.resolve(true);
  try {
    return Promise.resolve(current.resume())
      .then(() => current.state === 'running')
      .catch(() => false);
  } catch {
    return Promise.resolve(false);
  }
}

/**
 * Calls `listener` whenever something a long-running sound follows may have
 * changed: the settings, the page's visibility, or the context (made or woken
 * by a gesture). Returns a function that removes it.
 */
export function onAudioChange(listener: () => void) {
  changes.add(listener);
  return () => {
    changes.delete(listener);
  };
}
function changed() {
  for (const listener of changes) {
    try {
      listener();
    } catch {
      /* Sound is optional. */
    }
  }
}
/** `loaded` is false while `value` is only the defaults the page opens with. */
export function setAudioPreferences(value: Preferences, loaded = true) {
  preferences = value;
  known = loaded;
  changed();
}
/** Make (or wake) the audio context. Call from a tap, click or key press. */
export function unlockAudio() {
  activated = true;
  if (!audioContext()) return;
  void resumeAudio();
  changed();
}

/**
 * A short synthesized tone: the stand-in cue for an event that has no
 * sound file yet. Plays only once the page may start sound.
 */
export function toneCue(frequency: number) {
  const current = audioContext();
  if (!current || audioMuted() || soundLevel('sfx') <= 0) return;
  void resumeAudio();
  try {
    const tone = current.createOscillator(),
      gain = current.createGain();
    tone.frequency.setValueAtTime(frequency, current.currentTime);
    tone.frequency.exponentialRampToValueAtTime(
      frequency / 2,
      current.currentTime + 0.18,
    );
    gain.gain.setValueAtTime(soundLevel('sfx') * 0.12, current.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, current.currentTime + 0.25);
    tone.connect(gain);
    gain.connect(current.destination);
    tone.start();
    tone.stop(current.currentTime + 0.3);
  } catch {
    /* No cue this time. */
  }
}

// The first gesture makes the context; a later one wakes it after the
// system suspended it (an iPhone call, another app taking the audio).
// Showing the page again wakes it too, and the music follows the visibility.
if (typeof document !== 'undefined' && document.addEventListener) {
  const gesture = () => {
    if (!context || context.state !== 'running') unlockAudio();
  };
  for (const type of ['pointerdown', 'keydown', 'touchend'])
    document.addEventListener(type, gesture, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void resumeAudio();
    changed();
  });
}
