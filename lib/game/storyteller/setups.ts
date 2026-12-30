// Separate lists for public Standard tables (5–10) and controlled Plus
// tables (8–20). A saved game must match a setup on its own list.
//
// Eight to ten seats use the Storyteller's own role presets. Five to seven
// seats, where the catalogue has no presets, use fixed role sets written
// here: each fits the standard counts for its size and is Balanced under
// the team strength verdict (tests/storyteller-setups.test.ts). Below seven
// seats no curse is placed, no Horror mask is drawn and no evil
// introduction is made, as the standard counts and the setup rules say.
import { ROLE_PRESETS } from '../hof/presets.ts';
import type { Curse } from '../types/roles.ts';
import { TEAM_COUNTS } from '../types/setup.ts';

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

/** Every Standard setup the server may deal, smallest table first. */
export const AUTOMATIC_SETUPS: readonly AutomaticSetup[] = [
  fixed(5, 'Lanterns', [
    'detective',
    'hoflibrarian',
    'judge',
    'succubus',
    'monster',
  ]),
  fixed(5, 'Locked doors', [
    'doctor',
    'carpenter',
    'vigilante',
    'banshee',
    'wraith',
  ]),
  fixed(5, 'Fear and fire', [
    'carpenter',
    'detective',
    'apothecary',
    'basilisk',
    'monster',
  ]),
  fixed(6, 'Lanterns', [
    'detective',
    'mortician',
    'apothecary',
    'teacher',
    'succubus',
    'monster',
  ]),
  fixed(6, 'Locked doors', [
    'doctor',
    'hoflibrarian',
    'vigilante',
    'pastor',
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
      'succubus',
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
      'vigilante',
      'pastor',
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
      'carpenter',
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

// One explicit extension of the Courthouse family. Each row takes only
// the seats and curses specified in that size's rule matrix.
function largePlus(players: number): AutomaticSetup {
  const [villagers, cursed, travelers, haunts] = TEAM_COUNTS[players];
  const good = [
    'judge',
    'vigilante',
    'magistrate',
    'hoflibrarian',
    'mayor',
    'teacher',
    'doctor',
    'bodydouble',
    'detective',
    'carpenter',
    'exorcist',
    'pastor',
  ];
  const neutral = ['juror', 'guardian', 'jester'];
  const evil = ['succubus', 'basilisk', 'banshee', 'hexer'];
  const curses: Curse[] = ['amnesiac', 'vengeful', 'fractured', 'drunk'];
  return {
    id: 'horrorsPlus-' + players + '-courthouse',
    name: 'Courthouse',
    players,
    roles: [
      ...good.slice(0, villagers),
      ...neutral.slice(0, travelers),
      ...evil.slice(0, haunts),
      players < 15 ? 'monster' : 'ghoul',
    ],
    curses: curses.slice(0, cursed),
  };
}
export const PLUS_SETUPS: readonly AutomaticSetup[] = [
  ...ROLE_PRESETS.filter((p) => p.version === 'horrorsPlus').map((p) => ({
    ...p,
    preset: p.id,
  })),
  ...[13, 14, 15, 16, 17, 18, 19, 20].map(largePlus),
];

export const setupsFor = (players: number, script: string = 'horrors') => {
  const list =
    script === 'horrors'
      ? AUTOMATIC_SETUPS
      : script === 'horrorsPlus'
        ? PLUS_SETUPS
        : [];
  return list.filter((s) => s.players === players);
};
export const setupById = (id: string) =>
  AUTOMATIC_SETUPS.find((s) => s.id === id) ??
  PLUS_SETUPS.find((s) => s.id === id);

const sortedIds = (ids: readonly string[]) => [...ids].sort().join(',');

/**
 * The setup whose roles and curses `roles` and `curses` are exactly, or
 * undefined when they match none. Order does not matter; count does.
 */
export function setupMatching(
  roles: readonly string[],
  curses: readonly string[],
  script: string = 'horrors',
): AutomaticSetup | undefined {
  return setupsFor(roles.length, script).find(
    (s) =>
      sortedIds(s.roles) === sortedIds(roles) &&
      sortedIds(s.curses) === sortedIds(curses),
  );
}
