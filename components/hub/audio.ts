import {
  defaultPreferences,
  type Preferences,
} from '../../lib/accounts/preferences.ts';
import { nativeCue, type Cue } from '../../lib/native/bridge.ts';

// A quiet, original three-note ambient bed. No third-party audio downloads.
const BED = [110, 164.81, 220.4];

let preferences = defaultPreferences;
let context: AudioContext | undefined;
let music: GainNode | undefined;
// The bed's oscillators, while it plays. Empty whenever the table has no
// atmosphere or Music is at zero, so nothing runs for sound nobody hears.
let bed: OscillatorNode[] = [];
let ambient = false;
let visibilityBound = false;

const wanted = () => ambient && preferences.music > 0;
const muted = () =>
  typeof document !== 'undefined' &&
  document.hidden &&
  preferences.muteInBackground;

/**
 * The shared audio context, or undefined where Web Audio is missing or
 * refuses (no user gesture yet, a locked-down browser). Sound is optional:
 * nothing here may throw into the code that asked for it.
 */
function audio() {
  if (context) return context;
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
  }
  return context;
}
function resume() {
  try {
    void context?.resume()?.catch(() => {});
  } catch {
    /* Stays suspended until a later gesture. */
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
      wanted() && !muted() ? (preferences.music / 100) * 0.035 : 0,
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
export function unlockAudio() {
  if (!audio()) return;
  resume();
  if (!visibilityBound && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', mix);
    visibilityBound = true;
  }
  mix();
}
export function ambientAudio(on: boolean) {
  ambient = on;
  // Called from a gesture: the context is unlocked now, so raising Music
  // later can start the bed without another one.
  if (on) unlockAudio();
  else mix();
}
function toneCue(frequency: number) {
  unlockAudio();
  if (!context || muted()) return;
  try {
    const tone = context.createOscillator(),
      gain = context.createGain();
    tone.frequency.setValueAtTime(frequency, context.currentTime);
    tone.frequency.exponentialRampToValueAtTime(
      frequency / 2,
      context.currentTime + 0.18,
    );
    gain.gain.setValueAtTime(
      (preferences.sfx / 100) * 0.12,
      context.currentTime,
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.25);
    tone.connect(gain);
    gain.connect(context.destination);
    tone.start();
    tone.stop(context.currentTime + 0.3);
  } catch {
    /* No cue this time. */
  }
}
// In the app shells cues play natively, which respects the silent switch.
function cue(kind: Cue, frequency: number) {
  if (muted()) return;
  if (preferences.sfx <= 0) return;
  if (nativeCue(kind, (preferences.sfx / 100) * 0.3)) return;
  toneCue(frequency);
}
export function playCue() {
  cue('phase', 660);
}
export function errorCue() {
  cue('error', 180);
}
