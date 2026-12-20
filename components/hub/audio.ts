import {
  defaultPreferences,
  type Preferences,
} from '../../lib/accounts/preferences.ts';

// The app's one audio context and the settings every sound follows: the
// Music and Effects volumes and mute in background. Event sounds play
// through ./sound.ts; the table's music bed is below.

// A quiet, original three-note ambient bed. No third-party audio downloads.
const BED = [110, 164.81, 220.4];

let preferences = defaultPreferences;
let context: AudioContext | undefined;
let music: GainNode | undefined;
// The bed's oscillators, while it plays. Empty whenever the table has no
// atmosphere or Music is at zero, so nothing runs for sound nobody hears.
let bed: OscillatorNode[] = [];
let ambient = false;
// The viewer has tapped, clicked or pressed a key on this page, so the
// browser lets sound start. Before that no audio context is made: making
// one would only log the browser's autoplay warning.
let activated = false;
const ready = new Set<(context: AudioContext) => void>();

const wanted = () => ambient && preferences.music > 0;

/** The settings sounds follow now. */
export function audioPreferences() {
  return preferences;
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
    const created = new AudioContext();
    const gain = created.createGain();
    gain.gain.value = 0;
    gain.connect(created.destination);
    context = created;
    music = gain;
  } catch {
    context = undefined;
    music = undefined;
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

/** Start, stop and set the level of the bed to match the settings. */
function mix() {
  if (!context || !music) return;
  try {
    if (wanted() && !bed.length) {
      bed = BED.map((frequency) => {
        const oscillator = context!.createOscillator();
        oscillator.frequency.value = frequency;
        oscillator.connect(music!);
        oscillator.start();
        return oscillator;
      });
    }
    music.gain.setTargetAtTime(
      wanted() && !audioMuted() ? (preferences.music / 100) * 0.035 : 0,
      context.currentTime,
      wanted() ? 0.3 : 0.05,
    );
    if (!wanted() && bed.length) {
      // After the short fade, so stopping makes no click.
      for (const oscillator of bed) oscillator.stop(context.currentTime + 0.3);
      bed = [];
    }
  } catch {
    bed = [];
  }
}
export function setAudioPreferences(value: Preferences) {
  preferences = value;
  mix();
}
/** Make (or wake) the audio context. Call from a tap, click or key press. */
export function unlockAudio() {
  activated = true;
  if (!audioContext()) return;
  void resumeAudio();
  mix();
}
export function ambientAudio(on: boolean) {
  ambient = on;
  // Called from a gesture: the context is unlocked now, so raising Music
  // later can start the bed without another one.
  if (on) unlockAudio();
  else mix();
}

/**
 * A short synthesized tone: the stand-in cue for an event that has no
 * sound file yet. Plays only once the page may start sound.
 */
export function toneCue(frequency: number) {
  const current = audioContext();
  if (!current || audioMuted() || preferences.sfx <= 0) return;
  void resumeAudio();
  try {
    const tone = current.createOscillator(),
      gain = current.createGain();
    tone.frequency.setValueAtTime(frequency, current.currentTime);
    tone.frequency.exponentialRampToValueAtTime(
      frequency / 2,
      current.currentTime + 0.18,
    );
    gain.gain.setValueAtTime(
      (preferences.sfx / 100) * 0.12,
      current.currentTime,
    );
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
// Showing the page again wakes it too, and the bed follows the visibility.
if (typeof document !== 'undefined' && document.addEventListener) {
  const gesture = () => {
    if (!context || context.state !== 'running') unlockAudio();
  };
  for (const type of ['pointerdown', 'keydown', 'touchend'])
    document.addEventListener(type, gesture, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void resumeAudio();
    mix();
  });
}
