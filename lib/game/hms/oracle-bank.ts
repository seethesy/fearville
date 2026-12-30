// Which of the Oracle's questions can be asked, and what is true: one entry
// for each question in ORACLE_BANK. A question about the Horror that hangs on
// whether a Sinful Villager counts as one has no answer here: that is the
// Storyteller's to decide.
import { CURSES, cursedCount, scriptRoles } from '../types.ts';
import type { Game, Player, Visit } from '../types.ts';
import { fitsTable } from '../types/setup.ts';
import {
  duskNeighbors,
  registersEvil,
  seatNeighbors,
  seats,
  team,
} from '../rules/shared.ts';
import { checkedAlignment, isSinful } from '../rules/identity.ts';
import type { OracleQuestion } from '../oracle.ts';

export type YesNo = 'Yes' | 'No';
type Rule = {
  /** False while the question has no answer to give. */
  can?: (g: Game) => boolean;
  /** Null leaves the answer to the Storyteller. */
  answer: (g: Game, p: Player, q: OracleQuestion) => boolean | null;
};

const isHorror = (p: Player) => team(p.role) === 'demon';
/** True for the Horror; undecided where only a Sinful Villager would be. */
const horrorAmong = (g: Game, players: Player[]) =>
  players.some(isHorror)
    ? true
    : players.some((q) => isSinful(g, q))
      ? null
      : false;
const inPlay = (g: Game, id: string | undefined) =>
  g.players.some((q) => q.role === id);
const named = (g: Game, ...ids: (string | undefined)[]) =>
  g.players.filter((q) => ids.includes(q.id));
/** Last night's visits as they landed. Hidden visits don't show. */
const lastVisits = (g: Game): Visit[] =>
  (g.hms?.lastNight?.visits ?? []).filter((v) => !v.hidden && v.from !== v.to);
const hasLastNight = (g: Game) => !!g.hms?.lastNight;
const hasCurses = (g: Game) =>
  cursedCount(g) > 0 || g.players.some((p) => p.curse);
/** Seats between two players, counted the short way round. */
function apart(g: Game, a: Player, b: Player) {
  const s = seats(g).map((q) => q.id);
  const d = Math.abs(s.indexOf(a.id) - s.indexOf(b.id));
  return Math.min(d, s.length - d);
}

const RULES: Record<string, Rule> = {
  inGame: { answer: (g, _, q) => inPlay(g, q.role) },
  feared: {
    can: hasLastNight,
    answer: (g, _, q) =>
      (g.hms?.lastNight?.feared.length ?? 0) >= Number(q.count),
  },
  curse: {
    can: hasCurses,
    answer: (g, _, q) => g.players.some((p) => p.curse === q.curse),
  },
  traveler: {
    can: (g) =>
      scriptRoles(g.script).some(
        (r) => r.team === 'traveler' && fitsTable(r, g.players.length),
      ),
    answer: (g, _, q) => inPlay(g, q.role),
  },
  neighborEvil: {
    answer: (g, p) => duskNeighbors(g, p).some((q) => registersEvil(g, q)),
  },
  evilPair: {
    answer: (g) =>
      seats(g).some(
        (p) =>
          registersEvil(g, p) &&
          seatNeighbors(g, p).some((q) => registersEvil(g, q)),
      ),
  },
  horrorVote: {
    can: (g) => g.ballots.length > 0,
    answer: (g) =>
      horrorAmong(
        g,
        g.players.filter((p) => g.ballots.some((b) => b.votes[p.id] === true)),
      ),
  },
  cursed: {
    can: hasCurses,
    answer: (g, _, q) => named(g, q.player).some((p) => !!p.curse),
  },
  lastExecuted: {
    can: (g) => !!g.hms?.executed?.length,
    answer: (g) =>
      named(g, g.hms?.executed?.at(-1)).some(
        (p) => checkedAlignment(g, p) === 'good',
      ),
  },
  // One the Necromancer brought back has died all the same.
  hauntDied: {
    answer: (g) =>
      g.players.some(
        (p) =>
          team(p.role) === 'minion' &&
          (!p.alive || !!g.hms?.revived?.includes(p.id)),
      ),
  },
  evilVisitor: {
    can: hasLastNight,
    answer: (g, p) => {
      const near = duskNeighbors(g, p, g.hms?.lastNight?.dead).map((q) => q.id);
      return lastVisits(g).some(
        (v) =>
          near.includes(v.to) &&
          named(g, v.from).some((q) => registersEvil(g, q)),
      );
    },
  },
  evil: {
    answer: (g, _, q) => named(g, q.player).some((p) => registersEvil(g, p)),
  },
  isRole: {
    answer: (g, _, q) => named(g, q.player).some((p) => p.role === q.role),
  },
  horrorOneOf: {
    answer: (g, _, q) => horrorAmong(g, named(g, q.player, q.other)),
  },
  sameTeam: {
    answer: (g, _, q) =>
      new Set(named(g, q.player, q.other).map((p) => checkedAlignment(g, p)))
        .size === 1,
  },
  visited: {
    can: hasLastNight,
    answer: (g, _, q) =>
      lastVisits(g).some((v) => v.from === q.player && v.to === q.other),
  },
  horrorNear: {
    answer: (g, p) =>
      horrorAmong(
        g,
        seats(g).filter((q) => q.id !== p.id && apart(g, p, q) <= 2),
      ),
  },
};

export const canAsk = (g: Game, id: string) =>
  RULES[id]?.can?.(g) ?? !!RULES[id];

/** The true answer, or null where the Storyteller decides. */
export function trueAnswer(
  g: Game,
  p: Player,
  q: OracleQuestion,
): YesNo | null {
  const answer = RULES[q.id].answer(g, p, q);
  return answer === null ? null : answer ? 'Yes' : 'No';
}

/** The curses a question may name. */
export const askableCurses = () => CURSES.map((k) => k.id);
/** How many feared Villagers a question counts to, by the table's size. */
export const fearedCount = (players: number) =>
  players < 10 ? '2' : players < 15 ? '3' : '4';
