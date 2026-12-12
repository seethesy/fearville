// FEAR-64: balanced role presets for Horrors of Fearville. Three per player
// count: Standard 8–10 and Plus 8–12. A preset is a role set plus the curses
// to place; it never names a player. Choosing one stores it as the table's
// role set (Game.roleSet); the Storyteller then places each role on a seat,
// or presses "Shuffle onto seats" (lib/game/engine/setup.ts).
//
// Static data and pure lookups only. Every preset fits the HOF_COUNTS row for
// its player count, uses roles from its version's roster, leaves at least 3
// out-of-play Villagers for Horror masks and is Balanced under the FEAR-63
// verdict (tests/presets.test.ts). Source: the decision record "Storyteller
// tools and game defaults" (Presets table). Holy Moon and Stars has none.
import { type Curse } from '../types/roles.ts';
import { isHorrorsScript, isPlusScript } from '../types/setup.ts';

export type PresetVersion = 'horrors' | 'horrorsPlus';
export type RolePreset = {
  /** Stable id, for example `horrors-9-fear-and-fire`. */
  id: string;
  name: string;
  version: PresetVersion;
  players: number;
  /** Role ids, one per seat. */
  roles: readonly string[];
  /** Curses to place, one per cursed Villager. */
  curses: readonly Curse[];
};

const slug = (name: string) => name.toLowerCase().replace(/\s+/g, '-');
const preset = (
  version: PresetVersion,
  players: number,
  name: string,
  roles: string[],
  curses: Curse[],
): RolePreset => ({
  id: `${version}-${players}-${slug(name)}`,
  name,
  version,
  players,
  roles,
  curses,
});

/** All 24 presets, three per version and player count, in display order. */
export const ROLE_PRESETS: readonly RolePreset[] = [
  // Standard
  preset(
    'horrors',
    8,
    'Lanterns',
    [
      'detective',
      'watchman',
      'hoflibrarian',
      'teacher',
      'carpenter',
      'drifter',
      'sphinx',
      'monster',
    ],
    ['amnesiac'],
  ),
  preset(
    'horrors',
    8,
    'Locked doors',
    [
      'doctor',
      'judge',
      'hoflibrarian',
      'hunter',
      'tracker',
      'executioner',
      'banshee',
      'wraith',
    ],
    ['drunk'],
  ),
  preset(
    'horrors',
    8,
    'Fear and fire',
    [
      'detective',
      'doctor',
      'teacher',
      'apothecary',
      'mortician',
      'executioner',
      'basilisk',
      'monster',
    ],
    ['fractured'],
  ),
  preset(
    'horrors',
    9,
    'Lanterns',
    [
      'detective',
      'watchman',
      'hoflibrarian',
      'teacher',
      'mortician',
      'carpenter',
      'drifter',
      'sphinx',
      'monster',
    ],
    ['amnesiac'],
  ),
  preset(
    'horrors',
    9,
    'Locked doors',
    [
      'doctor',
      'judge',
      'apothecary',
      'hunter',
      'tracker',
      'hoflibrarian',
      'executioner',
      'banshee',
      'wraith',
    ],
    ['vengeful'],
  ),
  preset(
    'horrors',
    9,
    'Fear and fire',
    [
      'detective',
      'doctor',
      'judge',
      'apothecary',
      'mortician',
      'teacher',
      'executioner',
      'basilisk',
      'monster',
    ],
    ['fractured'],
  ),
  preset(
    'horrors',
    10,
    'Lanterns',
    [
      'detective',
      'watchman',
      'hoflibrarian',
      'teacher',
      'mortician',
      'carpenter',
      'apothecary',
      'drifter',
      'sphinx',
      'monster',
    ],
    ['amnesiac', 'fractured'],
  ),
  preset(
    'horrors',
    10,
    'Locked doors',
    [
      'doctor',
      'judge',
      'watchman',
      'hunter',
      'teacher',
      'hoflibrarian',
      'apothecary',
      'executioner',
      'banshee',
      'wraith',
    ],
    ['drunk', 'fractured'],
  ),
  preset(
    'horrors',
    10,
    'Fear and fire',
    [
      'detective',
      'doctor',
      'judge',
      'apothecary',
      'mortician',
      'teacher',
      'watchman',
      'executioner',
      'basilisk',
      'monster',
    ],
    ['vengeful', 'sinful'],
  ),
  // Plus
  preset(
    'horrorsPlus',
    8,
    'Courthouse',
    [
      'judge',
      'vigilante',
      'magistrate',
      'hoflibrarian',
      'mayor',
      'juror',
      'succubus',
      'monster',
    ],
    ['amnesiac'],
  ),
  preset(
    'horrorsPlus',
    8,
    'Sanctuary',
    [
      'doctor',
      'bodydouble',
      'pastor',
      'watchman',
      'teacher',
      'guardian',
      'basilisk',
      'ghoul',
    ],
    ['fractured'],
  ),
  preset(
    'horrorsPlus',
    8,
    'Haunted',
    [
      'detective',
      'exorcist',
      'apothecary',
      'tracker',
      'hofmedium',
      'drifter',
      'hexer',
      'wraith',
    ],
    ['vengeful'],
  ),
  preset(
    'horrorsPlus',
    9,
    'Courthouse',
    [
      'judge',
      'vigilante',
      'magistrate',
      'hoflibrarian',
      'mortician',
      'mayor',
      'juror',
      'succubus',
      'monster',
    ],
    ['amnesiac'],
  ),
  preset(
    'horrorsPlus',
    9,
    'Sanctuary',
    [
      'doctor',
      'bodydouble',
      'pastor',
      'watchman',
      'teacher',
      'hoflibrarian',
      'guardian',
      'banshee',
      'ghoul',
    ],
    ['drunk'],
  ),
  preset(
    'horrorsPlus',
    9,
    'Haunted',
    [
      'detective',
      'exorcist',
      'apothecary',
      'tracker',
      'hofmedium',
      'carpenter',
      'drifter',
      'hexer',
      'wraith',
    ],
    ['fractured'],
  ),
  preset(
    'horrorsPlus',
    10,
    'Courthouse',
    [
      'judge',
      'vigilante',
      'magistrate',
      'hoflibrarian',
      'mortician',
      'mayor',
      'tracker',
      'juror',
      'succubus',
      'monster',
    ],
    ['amnesiac', 'vengeful'],
  ),
  preset(
    'horrorsPlus',
    10,
    'Sanctuary',
    [
      'doctor',
      'bodydouble',
      'pastor',
      'watchman',
      'teacher',
      'hoflibrarian',
      'hunter',
      'guardian',
      'banshee',
      'ghoul',
    ],
    ['drunk', 'fractured'],
  ),
  preset(
    'horrorsPlus',
    10,
    'Haunted',
    [
      'detective',
      'exorcist',
      'apothecary',
      'tracker',
      'hofmedium',
      'carpenter',
      'watchman',
      'drifter',
      'hexer',
      'wraith',
    ],
    ['drunk', 'fractured'],
  ),
  preset(
    'horrorsPlus',
    11,
    'Courthouse',
    [
      'judge',
      'vigilante',
      'magistrate',
      'hoflibrarian',
      'mortician',
      'mayor',
      'tracker',
      'juror',
      'succubus',
      'sphinx',
      'monster',
    ],
    ['amnesiac'],
  ),
  preset(
    'horrorsPlus',
    11,
    'Sanctuary',
    [
      'doctor',
      'bodydouble',
      'pastor',
      'watchman',
      'teacher',
      'hoflibrarian',
      'hunter',
      'guardian',
      'banshee',
      'basilisk',
      'ghoul',
    ],
    ['fractured'],
  ),
  preset(
    'horrorsPlus',
    11,
    'Haunted',
    [
      'detective',
      'exorcist',
      'apothecary',
      'tracker',
      'hofmedium',
      'carpenter',
      'watchman',
      'executioner',
      'hexer',
      'banshee',
      'wraith',
    ],
    ['drunk'],
  ),
  preset(
    'horrorsPlus',
    12,
    'Courthouse',
    [
      'judge',
      'vigilante',
      'magistrate',
      'hoflibrarian',
      'mortician',
      'mayor',
      'tracker',
      'carpenter',
      'juror',
      'succubus',
      'sphinx',
      'monster',
    ],
    ['amnesiac', 'vengeful'],
  ),
  preset(
    'horrorsPlus',
    12,
    'Sanctuary',
    [
      'doctor',
      'bodydouble',
      'pastor',
      'watchman',
      'teacher',
      'detective',
      'hunter',
      'hoflibrarian',
      'guardian',
      'banshee',
      'basilisk',
      'ghoul',
    ],
    ['vengeful', 'fractured'],
  ),
  preset(
    'horrorsPlus',
    12,
    'Haunted',
    [
      'detective',
      'exorcist',
      'apothecary',
      'tracker',
      'hofmedium',
      'carpenter',
      'watchman',
      'mortician',
      'executioner',
      'hexer',
      'succubus',
      'wraith',
    ],
    ['drunk', 'fractured'],
  ),
];

/**
 * The presets offered for a script and table size: three for Standard 8–10
 * and Plus 8–12, none for other sizes or for Holy Moon and Stars.
 */
export function presetsFor(
  script: string | undefined,
  players: number,
): RolePreset[] {
  if (!isHorrorsScript(script)) return [];
  const version: PresetVersion = isPlusScript(script)
    ? 'horrorsPlus'
    : 'horrors';
  return ROLE_PRESETS.filter(
    (p) => p.version === version && p.players === players,
  );
}

export const presetById = (id: string): RolePreset | undefined =>
  ROLE_PRESETS.find((p) => p.id === id);
