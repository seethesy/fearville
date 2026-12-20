// The table's soundtrack: its tracks, the order they play in, the shape of
// the crossfade between two of them and the devices that play it. The
// player that streams the files is components/hub/music.ts.

import { isTableSpeaker } from './speaker.ts';

/** The four tracks in public/audio/music/, as supplied (never re-encoded). */
export const MUSIC_TRACKS = [
  'lanterns-at-dusk.mp3',
  'three-masks.mp3',
  'the-night-rite.mp3',
  'a-show-of-hands.mp3',
] as const;

export const musicUrl = (track: number) =>
  `/audio/music/${MUSIC_TRACKS[track]}`;

/** Seconds two tracks overlap: the next starts this long before the end. */
export const CROSSFADE_SECONDS = 2;

/**
 * The tracks in play order: each cycle holds every track once in a new
 * random order, and a cycle never starts with the track that ended the one
 * before, so no track follows itself.
 */
export function musicOrder(count = MUSIC_TRACKS.length, random = Math.random) {
  let cycle: number[] = [];
  let last: number | undefined;
  return {
    next() {
      if (!cycle.length) {
        cycle = Array.from({ length: count }, (_, i) => i);
        for (let i = count - 1; i > 0; i--) {
          const j = Math.floor(random() * (i + 1));
          [cycle[i], cycle[j]] = [cycle[j], cycle[i]];
        }
        if (count > 1 && cycle[0] === last) {
          const j = 1 + Math.floor(random() * (count - 1));
          [cycle[0], cycle[j]] = [cycle[j], cycle[0]];
        }
      }
      last = cycle.shift()!;
      return last;
    },
  };
}

/**
 * Equal-power crossfade curves: the outgoing gain falls along a cosine and
 * the incoming gain rises along a sine of the same progress, so
 * out² + in² = 1 throughout and the summed power stays constant.
 */
export function crossfadeCurves(steps = 64) {
  const fadeOut = new Float32Array(steps);
  const fadeIn = new Float32Array(steps);
  for (let i = 0; i < steps; i++) {
    const angle = (i / (steps - 1)) * (Math.PI / 2);
    fadeOut[i] = Math.cos(angle);
    fadeIn[i] = Math.sin(angle);
  }
  return { fadeOut, fadeIn };
}

/**
 * Whether this device plays the table's soundtrack. At a table played in
 * person (the sandbox included) the Storyteller's device is the room's one
 * speaker, as for the table's event sounds (./speaker.ts), so a player's
 * phone plays none whatever its Music level. At an Online Play table every
 * device plays its own. An admin watching a live table plays none.
 */
export function playsTableMusic(view: {
  host: boolean;
  observer?: boolean;
  sandboxHost?: boolean;
  online?: unknown;
}) {
  if (view.observer) return false;
  return !!view.online || isTableSpeaker(view) || !!view.sandboxHost;
}
