import type { Phase } from './game/types.ts';
import { winnerVerdict } from './game/winner.ts';

// Where a page stands in the moonlit town: the places, the moon's spot in
// each, the place of each phase at a table, and the place this tab was in
// last. The drawing is components/scene.tsx; rules: docs/design-standards.md,
// Scenes.

export type Place =
  | 'gate'
  | 'hill'
  | 'campfire'
  | 'signpost'
  | 'lake'
  | 'far-hills'
  | 'square'
  | 'night'
  | 'day'
  | 'court'
  | 'good'
  | 'evil'
  | 'jester';

/**
 * The moon in each place: its middle (x, y) in a picture 390 wide, and its
 * size next to the lake's, the largest. Over the dark hill it is small, 46
 * wide and whole behind the page's top row, where nothing is written. The day,
 * the court and the endings are painted sky and all: their moon is behind the
 * picture, small, and rises from there at night.
 */
export const MOON: Record<Place, readonly [number, number, number]> = {
  gate: [195, 205, 1],
  hill: [195, 28, 1 / 6],
  campfire: [246, 104, 0.44],
  signpost: [134, 82, 0.26],
  lake: [195, 240, 1],
  'far-hills': [340, 40, 0.17],
  square: [195, 142, 0.2],
  night: [196, 166, 0.28],
  day: [290, 60, 0.2],
  court: [300, 80, 0.2],
  good: [195, 220, 0.2],
  evil: [300, 80, 0.2],
  jester: [300, 80, 0.2],
};

/** The place behind each main destination (`active` in the hub's shell). */
const DESTINATIONS: Record<string, Place> = {
  Play: 'gate',
  Puzzles: 'hill',
  Social: 'campfire',
  Rules: 'signpost',
  Profile: 'lake',
};

/** The place of a page: its own, else its destination's, else the far hills. */
export function placeOf(active: string, own?: Place): Place {
  return own ?? DESTINATIONS[active] ?? 'far-hills';
}

/**
 * The place of a table's phase. It follows the phase and, once the game has
 * ended, the winner alone, so everyone at a table stands in the same place
 * and it tells nothing about a player.
 */
const PHASE_PLACES: Record<Phase, Place> = {
  lobby: 'square',
  night: 'night',
  discovery: 'day',
  discussion: 'day',
  nomination: 'court',
  defense: 'court',
  voting: 'court',
  dayReview: 'court',
  ended: 'square',
};

/**
 * The place behind a table. The Storyteller prepares a game by night. A game
 * that Good, Evil or the Jester won ends in the winner's own place; one that
 * ended with no winner stays in the square.
 */
export function tablePlace(
  { phase, winner }: { phase: Phase; winner: string },
  setup = false,
): Place {
  if (phase === 'lobby' && setup) return 'night';
  const side = phase === 'ended' ? winnerVerdict(winner).side : null;
  return side ?? PHASE_PLACES[phase];
}

/** How long a change of place takes, in milliseconds. */
export const SCENE_MOTION = { arrive: 520, leave: 420, moon: 620 } as const;

/** sessionStorage: the place of the last page this tab showed. */
export const PLACE_KEY = 'fearville-place';

/** The place this tab was in last; null on the first page of a session. */
export function lastPlace(): Place | null {
  try {
    const place = window.sessionStorage.getItem(PLACE_KEY);
    return place && Object.hasOwn(MOON, place) ? (place as Place) : null;
  } catch {
    return null;
  }
}

export function rememberPlace(place: Place) {
  try {
    window.sessionStorage.setItem(PLACE_KEY, place);
  } catch {
    /* The next page's moon stands still. */
  }
}
