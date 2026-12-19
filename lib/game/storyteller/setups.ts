// The positive list of setups the server deals: a complete Horrors of
// Fearville Standard role set, with its curses, for each table size from
// five to ten. Nothing outside this list is ever dealt or run, and a saved
// game that matches none of them is never handed to the server.
//
// Eight to ten seats use the Storyteller's own role presets. Five to seven
// seats, where the catalogue has no presets, use fixed role sets written
// here: each fits the standard counts for its size and is Balanced under
// the team strength verdict (tests/storyteller-setups.test.ts). Below seven
// seats no curse is placed, no Horror mask is drawn and no evil
// introduction is made, as the standard counts and the setup rules say.
import { ROLE_PRESETS } from '../hof/presets.ts';
import type { Curse } from '../types/roles.ts';
import { AUTOMATIC_MAX_SEATS, AUTOMATIC_MIN_SEATS } from '../types/setup.ts';

export type AutomaticSetup = {
  /** Stable id, for example `horrors-7-lanterns`. */
  id: string;
  name: string;
  players: number;
  /** Role ids, one per seat. */
  roles: readonly string[];
  /** Curses to place, one per cursed Villager. */
  curses: readonly Curse[];
  /** The role preset it is, when it is one. */
  preset?: string;
};

const slug = (name: string) => name.toLowerCase().replace(/\s+/g, '-');
const fixed = (
  players: number,
  name: string,
  roles: string[],
  curses: Curse[] = [],
): AutomaticSetup => ({
  id: `horrors-${players}-${slug(name)}`,
  name,
  players,
  roles,
  curses,
});

/**
 * Standard roles the server never deals, by id. Empty: every active
 * Standard role has a setup that covers it. A role goes here, with its
 * reason in the decision matrix, when a rule it needs is not written yet.
 */
export const EXCLUDED_ROLES: readonly string[] = [];

/** Every setup the server may deal, smallest table first. */
export const AUTOMATIC_SETUPS: readonly AutomaticSetup[] = [
  fixed(5, 'Lanterns', [
    'detective',
    'hoflibrarian',
    'carpenter',
    'sphinx',
    'monster',
  ]),
  fixed(5, 'Locked doors', [
    'doctor',
    'teacher',
    'hunter',
    'banshee',
    'wraith',
  ]),
  fixed(5, 'Fear and fire', [
    'doctor',
    'detective',
    'apothecary',
    'basilisk',
    'monster',
  ]),
  fixed(6, 'Lanterns', [
    'detective',
    'mortician',
    'hoflibrarian',
    'teacher',
    'sphinx',
    'monster',
  ]),
  fixed(6, 'Locked doors', [
    'doctor',
    'hoflibrarian',
    'hunter',
    'tracker',
    'banshee',
    'wraith',
  ]),
  fixed(6, 'Fear and fire', [
    'doctor',
    'detective',
    'mortician',
    'apothecary',
    'basilisk',
    'monster',
  ]),
  fixed(
    7,
    'Lanterns',
    [
      'detective',
      'watchman',
      'hoflibrarian',
      'teacher',
      'carpenter',
      'sphinx',
      'monster',
    ],
    ['amnesiac'],
  ),
  fixed(
    7,
    'Locked doors',
    [
      'doctor',
      'judge',
      'hunter',
      'tracker',
      'hoflibrarian',
      'banshee',
      'wraith',
    ],
    ['drunk'],
  ),
  fixed(
    7,
    'Fear and fire',
    [
      'doctor',
      'detective',
      'apothecary',
      'mortician',
      'teacher',
      'basilisk',
      'monster',
    ],
    ['vengeful'],
  ),
  ...ROLE_PRESETS.filter((p) => p.version === 'horrors').map(
    (p): AutomaticSetup => ({
      id: p.id,
      name: p.name,
      players: p.players,
      roles: p.roles,
      curses: p.curses,
      preset: p.id,
    }),
  ),
];

/**
 * The setups for a table of `players` seats, in list order. Empty outside
 * `AUTOMATIC_MIN_SEATS` to `AUTOMATIC_MAX_SEATS`.
 */
export const setupsFor = (players: number) =>
  players >= AUTOMATIC_MIN_SEATS && players <= AUTOMATIC_MAX_SEATS
    ? AUTOMATIC_SETUPS.filter((s) => s.players === players)
    : [];

export const setupById = (id: string) =>
  AUTOMATIC_SETUPS.find((s) => s.id === id);

const sortedIds = (ids: readonly string[]) => [...ids].sort().join(',');

/**
 * The setup whose roles and curses `roles` and `curses` are exactly, or
 * undefined when they match none. Order does not matter; count does.
 */
export function setupMatching(
  roles: readonly string[],
  curses: readonly string[],
): AutomaticSetup | undefined {
  return setupsFor(roles.length).find(
    (s) =>
      sortedIds(s.roles) === sortedIds(roles) &&
      sortedIds(s.curses) === sortedIds(curses),
  );
}
