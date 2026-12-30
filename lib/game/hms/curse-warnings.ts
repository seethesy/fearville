// Curses that give themselves away on a role, or leave it nothing to do. The
// Storyteller reads the warning beside the seat and may go on anyway: nothing
// here is a setup check (`curseChecks` in lib/game/rules/setup.ts), and no
// player is ever sent it.
import type { CurseWarning, Game } from '../types.ts';

const SHOWS_AT_ONCE =
  'They will see at once that nothing happened, so they will know they are Drunk.';
const NOT_EVERY_NIGHT =
  'This ability doesn’t work every night, so changing roles would lose it.';
const NAMES_ITSELF = 'Their first choice names the role at once.';

/** One entry for each pair. Without a `role` it is any Villager; with a
 * `beside`, only while that role is in the game. */
export const CURSE_WARNINGS: readonly (CurseWarning & { beside?: string })[] = [
  {
    curse: 'sinful',
    beside: 'blackhole',
    text: 'The Black Hole already makes Villagers Sinful. One more leaves Good with little to trust.',
  },
  { curse: 'drunk', role: 'polestar', text: SHOWS_AT_ONCE },
  { curse: 'drunk', role: 'amaterasu', text: SHOWS_AT_ONCE },
  { curse: 'fractured', role: 'celestial', text: NOT_EVERY_NIGHT },
  { curse: 'fractured', role: 'starcrossed', text: NOT_EVERY_NIGHT },
  { curse: 'fractured', role: 'redtulip', text: NOT_EVERY_NIGHT },
  { curse: 'fractured', role: 'aurora', text: NOT_EVERY_NIGHT },
  { curse: 'fractured', role: 'astronaut', text: NOT_EVERY_NIGHT },
  { curse: 'fractured', role: 'asterism', text: NOT_EVERY_NIGHT },
  { curse: 'fractured', role: 'stargazer', text: NOT_EVERY_NIGHT },
  { curse: 'amnesiac', role: 'oracle', text: NAMES_ITSELF },
  { curse: 'amnesiac', role: 'prophet', text: NAMES_ITSELF },
  { curse: 'amnesiac', role: 'amaterasu', text: NAMES_ITSELF },
];

/** The warnings that hold at this table now. A role chosen for the role set is
 * in the game before it has a seat. */
export function curseWarnings(g: Game): CurseWarning[] {
  const roles = [
    ...g.players.filter((p) => !p.departed).map((p) => p.role),
    ...(g.phase === 'lobby' ? (g.roleSet?.roles ?? []) : []),
  ];
  return CURSE_WARNINGS.filter(
    ({ beside }) => !beside || roles.includes(beside),
  ).map(({ curse, role, text }) => ({ curse, ...(role && { role }), text }));
}
