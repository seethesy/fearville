// Where a page stands in the moonlit town: the places, the moon's spot in
// each, and the place this tab was in last. The drawing is
// components/scene.tsx; rules: docs/design-standards.md, Scenes.

export type Place =
  | 'gate'
  | 'hill'
  | 'campfire'
  | 'signpost'
  | 'lake'
  | 'far-hills';

/**
 * The moon in each place: its middle (x, y) in a picture 390 wide, and its
 * size next to the lake's, the largest. Over the dark hill it is just out of
 * sight above the page.
 */
export const MOON: Record<Place, readonly [number, number, number]> = {
  gate: [195, 146, 0.55],
  hill: [195, -60, 0.4],
  campfire: [246, 104, 0.44],
  signpost: [134, 82, 0.26],
  lake: [195, 240, 1],
  'far-hills': [340, 40, 0.17],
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
