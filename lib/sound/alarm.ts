// The alarm that rings on the players' phones while a phase of the day waits
// at 0:00: which devices ring, and the bell the app makes itself until
// public/audio/sfx/ holds a file named after `timer.alarm`.
import { dayStep } from '../game/types/state.ts';

type AlarmGame = {
  host: boolean;
  observer?: boolean;
  sandbox?: boolean;
  online: object | null;
  automatic: object | null;
  phase: string;
  deadline: number | null;
};

/**
 * When this device starts to ring, in server time, or null when it does not:
 * only a player's phone, dead or alive, at a table in one room whose phases
 * wait for a Storyteller. Never the Storyteller's device, an admin watching,
 * Online Play, a Sandbox, a table that runs itself, or a phase with no timer
 * (the night, a paused clock).
 */
export function alarmDeadline(game: AlarmGame) {
  const player = !game.host && !game.observer;
  const room = !game.online && !game.sandbox && !game.automatic;
  return player && room && game.phase in dayStep ? game.deadline : null;
}

/** One low and one high tone: the length of the bell's loop, and of the
 * phone's pulse. */
export const ALARM_BEAT_MS = 500;

/** The hammer hits this often in a second. */
const HITS = 16;
const TONES = [1120, 1424];
/** Each partial's pitch over the tone, and its strength. */
const PARTIALS = [
  [1, 1],
  [2, 0.7],
  [2.76, 0.6],
  [4.1, 0.35],
] as const;
/** How far the bell is driven into clipping: harsher, and louder at one peak. */
const DRIVE = 2.2;

/**
 * One beat of a harsh two-tone alarm bell, as samples from -1 to 1. Every
 * partial makes whole waves between two hits, so each hit, the change of tone
 * and the loop's own seam fall on silence and the bell loops with no gap or
 * click.
 */
export function alarmBell(sampleRate: number) {
  const length = Math.round((sampleRate * ALARM_BEAT_MS) / 1000);
  const samples = new Float32Array(length);
  const hits = (HITS * ALARM_BEAT_MS) / 1000;
  for (let i = 0; i < length; i++) {
    const at = (i / length) * hits;
    const tone = TONES[at < hits / 2 ? 0 : 1];
    const since = at % 1;
    let wave = 0;
    for (const [ratio, strength] of PARTIALS) {
      const cycles = Math.round((tone * ratio) / HITS);
      wave += strength * Math.sin(2 * Math.PI * cycles * since);
    }
    samples[i] = Math.tanh(wave * DRIVE * (1 - 0.45 * since));
  }
  return samples;
}
