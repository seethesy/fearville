// The soundtrack: its tracks, the order they play in, the shape of the
// crossfade between two of them and the devices that play it at a table. The
// player is components/hub/music.ts.

import { isTableSpeaker } from './speaker.ts';

/**
 * The four tracks in public/audio/music/, as supplied (never re-encoded).
 * phone/ there holds a smaller copy of each under the same name (128 kbps, at
 * most 4.5 MB): the one exception, for phones and tablets.
 */
export const MUSIC_TRACKS = [
  'lanterns-at-dusk.mp3',
  'three-masks.mp3',
  'the-night-rite.mp3',
  'a-show-of-hands.mp3',
] as const;

export const musicUrl = (track: number, small = false) =>
  `/audio/music/${small ? 'phone/' : ''}${MUSIC_TRACKS[track]}`;

/**
 * Names the tracks' contents. Devices keep their copies under it, so change
 * it with the files (tests/music-files.test.ts gives the new value).
 */
export const MUSIC_VERSION = 'ba40eb65';

/** Seconds two tracks overlap: the next starts this long before the end. */
export const CROSSFADE_SECONDS = 2;

/**
 * The tracks in play order: each cycle holds every track once in a new
 * random order, and a cycle never starts with the track that ended the one
 * before, so no track follows itself. `kept` goes on with an earlier order.
 */
export function musicOrder(
  count = MUSIC_TRACKS.length,
  random = Math.random,
  kept?: { cycle: number[]; last?: number },
) {
  let cycle = [...(kept?.cycle ?? [])];
  let last = kept?.last;
  return {
    /** The tracks left in this cycle, in order. */
    left: () => [...cycle],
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

/** Where the soundtrack was: enough to go on after the page loads anew. */
export type MusicPlace = {
  /** The track that played, and the second it had reached. */
  track?: number;
  at: number;
  /** The tracks left in its cycle. */
  cycle: number[];
  /** The track that started last, which the next one never repeats. */
  last?: number;
};

/** A stored place, or undefined when it does not hold together. */
export function parseMusicPlace(raw: string | null | undefined) {
  try {
    const value = JSON.parse(raw ?? 'null') as Partial<MusicPlace> | null;
    const track = (n: unknown): n is number =>
      Number.isInteger(n) && MUSIC_TRACKS[n as number] !== undefined;
    if (!value || !Array.isArray(value.cycle) || !value.cycle.every(track))
      return undefined;
    const at = Number(value.at);
    return {
      track: track(value.track) ? value.track : undefined,
      at: Number.isFinite(at) && at > 0 ? at : 0,
      cycle: [...new Set(value.cycle)],
      last: track(value.last) ? value.last : undefined,
    } satisfies MusicPlace;
  } catch {
    return undefined;
  }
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
