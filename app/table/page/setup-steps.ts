import {
  TEAM_NAMES,
  TEAM_ORDER,
  role,
  type SetupCheck,
  type SetupStep,
  type Team,
} from '../../../lib/game/types.ts';
import { unseatedText } from '../../../lib/game/seat-order.ts';
import type { GameView } from '@/lib/game/view';
import { setupDecisions } from './setup-decisions.ts';

// The Storyteller's setup: four steps, in any order. A step has something
// left to do while the server reports a setup check for it
// (`game.setupChecks`), and the first night can start once none has and
// everyone sits.

export type { SetupStep };

export type StepInfo = {
  key: SetupStep;
  label: string;
  /** The button at the foot of the step's page. The last one goes back to the Lobby tab. */
  next: string;
  /** Spotlight target for the Storyteller tour. */
  tutorial: string;
};

export const STEPS: readonly StepInfo[] = [
  {
    key: 'roles',
    label: 'Roles',
    next: 'Next: Seats',
    tutorial: 'setup-roles',
  },
  {
    key: 'seats',
    label: 'Seats',
    next: 'Next: Setup',
    tutorial: 'setup-seats',
  },
  {
    key: 'setup',
    label: 'Setup',
    next: 'Next: Night Rite',
    tutorial: 'setup-picks',
  },
  {
    key: 'rite',
    label: 'Night Rite',
    next: 'Finish setup',
    tutorial: 'setup-rite',
  },
];

/** The text of each step's setup checks, in the server's order. */
export function checksByStep(
  checks: readonly SetupCheck[] | undefined,
): Record<SetupStep, string[]> {
  const by: Record<SetupStep, string[]> = {
    roles: [],
    seats: [],
    setup: [],
    rite: [],
  };
  for (const c of checks ?? []) by[c.step]?.push(c.text);
  return by;
}

/** The steps with something left to do, in step order. */
export const markedSteps = (checks: readonly SetupCheck[] | undefined) => {
  const by = checksByStep(checks);
  return STEPS.filter((s) => by[s.key].length).map((s) => s.key);
};

/** One line for a step's checks: the first, and how many more. */
export function summary(texts: readonly string[]) {
  if (!texts.length) return '';
  return texts.length === 1
    ? texts[0]
    : `${texts[0]} ${texts.length - 1} more to fix.`;
}

/** "1 role", "3 roles". */
const some = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const both = (parts: string[]) =>
  parts.length < 2
    ? (parts[0] ?? '')
    : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;

export type RoleCounts = Pick<GameView, 'roleDistribution' | 'cursedCount'>;

/** How far a role set is from the table's counts: more to choose, or too many. */
export function roleSetGaps(
  { roleDistribution, cursedCount }: RoleCounts,
  roles: readonly string[],
  curses: readonly string[],
) {
  const gaps: { key: Team | 'curse'; name: string; gap: number }[] = [];
  if (!roleDistribution) return gaps;
  for (const team of TEAM_ORDER) {
    const gap =
      roleDistribution[team] -
      roles.filter((id) => role(id)?.team === team).length;
    if (gap)
      gaps.push({ key: team, name: TEAM_NAMES[team].replace(/s$/, ''), gap });
  }
  const cursed = (cursedCount ?? 0) - curses.length;
  if (cursed) gaps.push({ key: 'curse', name: 'curse', gap: cursed });
  return gaps;
}

/** "Choose 2 more Villagers and 1 more curse. Take out 1 Haunt.", or ''. */
export function roleSetLine(
  counts: RoleCounts,
  roles: readonly string[],
  curses: readonly string[],
) {
  const gaps = roleSetGaps(counts, roles, curses);
  const extra = roles.length || curses.length ? 'more ' : '';
  const more = gaps
    .filter((g) => g.gap > 0)
    .map((g) => some(g.gap, extra + g.name));
  const less = gaps.filter((g) => g.gap < 0).map((g) => some(-g.gap, g.name));
  return [
    more.length ? `Choose ${both(more)}.` : '',
    less.length ? `Take out ${both(less)}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** The role set's roles and curses that no player holds. A curse the set names
 * twice is left until two players carry it. */
export function toPlace(game: Pick<GameView, 'players' | 'roleSet'>) {
  const roles = new Set<unknown>(game.players.map((p) => p.role));
  const curses = [...(game.roleSet?.curses ?? [])];
  for (const p of game.players) {
    const at = curses.indexOf(p.curse ?? '');
    if (at >= 0) curses.splice(at, 1);
  }
  return {
    roles: (game.roleSet?.roles ?? []).filter((id) => !roles.has(id)),
    curses,
  };
}

/**
 * What a step still needs, in one line, or '' when the server reports
 * nothing. The server's checks decide; where the role set says it more
 * plainly, its own words are used.
 */
export function stepLine(game: GameView, step: SetupStep): string {
  const texts = checksByStep(game.setupChecks)[step];
  if (!texts.length) return '';
  if (step === 'roles') {
    const line = roleSetLine(
      game,
      game.roleSet?.roles ?? [],
      game.roleSet?.curses ?? [],
    );
    return line || summary(texts);
  }
  if (step === 'seats') {
    const unseated = unseatedText(game.players);
    if (unseated) return unseated;
    const left = toPlace(game);
    const parts = [
      left.roles.length ? some(left.roles.length, 'role') : '',
      left.curses.length ? some(left.curses.length, 'curse') : '',
    ].filter(Boolean);
    if (parts.length) return `${both(parts)} left to place.`;
    const bare = game.players.filter((p) => !p.departed && !p.role).length;
    if (bare) return `${some(bare, 'player')} without a role.`;
  }
  if (step === 'setup') {
    const open = setupDecisions(game).filter((d) => !d.done);
    if (open.length)
      return `Still to choose: ${both(open.map((d) => d.title))}.`;
  }
  if (step === 'rite' && game.rite?.host) {
    const placed = new Set(game.rite.plans.flatMap((p) => p.members));
    const n = game.players.filter(
      (p) => !p.departed && !placed.has(p.id),
    ).length;
    if (n) return `${some(n, 'player')} not in a vigil.`;
  }
  return summary(texts);
}

/** Each step with something left to do and its line, in step order. */
export const stepLines = (game: GameView) =>
  STEPS.map(({ key, label }) => ({
    step: key,
    label,
    text: stepLine(game, key),
  })).filter((line) => line.text);
