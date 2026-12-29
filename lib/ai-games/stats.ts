// What each player did in a finished AI game, and how much they are likely to
// have enjoyed it. Everything here is counted from the game's own events.
import { role as roleOf } from '../game/types.ts';
import type { LogSeat } from './entries.ts';
import type { Ending, MatchEvent } from './events.ts';
import type { WinningSide } from '../game/winner.ts';

/** The five parts of enjoyment, each out of 10 and counting the same. */
export const ENJOYMENT = {
  close: 'close finish',
  doing: 'players with something to do',
  alive: 'time spent alive',
  informed: 'information that mattered',
  turns: 'comebacks',
} as const;
export type EnjoymentPart = keyof typeof ENJOYMENT;
/** An estimate: nobody played, so nobody can be asked. */
export type Enjoyment = { score: number; parts: Record<EnjoymentPart, number> };
export type SeatEnd = {
  alive: boolean;
  /** Such as "night 3"; '' for a player who lived. */
  died: string;
  how: '' | 'killed' | 'executed';
};
export type SeatStats = SeatEnd & {
  id: string;
  /** Null for a game that has no winner. */
  won: boolean | null;
  /** Choices made, and how many of them were drawn at random. */
  choices: number;
  random: number;
  /** Answers their ability gave them, and how many were so. */
  told: number;
  toldTrue: number;
  /** Votes given on somebody, and how many were what their side needs. */
  votes: number;
  votesHelped: number;
  /** Null for a game that has no winner. */
  enjoyment: Enjoyment | null;
};

const PARTS = Object.keys(ENJOYMENT) as EnjoymentPart[];
const tenth = (n: number) => Math.round(n * 10) / 10;
const outOfTen = (share: number) => tenth(Math.min(1, Math.max(0, share)) * 10);
const mean = (list: readonly number[]) =>
  list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;
function enjoyment(parts: Record<EnjoymentPart, number>): Enjoyment {
  return { score: tenth(mean(PARTS.map((p) => parts[p]))), parts };
}

type Death = { at: string; order: number; how: 'killed' | 'executed' };
/** Nights and days in the order they come: night 1, day 1, night 2. */
const orderOf = (e: Pick<MatchEvent, 'phase' | 'cycle'>) =>
  e.phase === 'night' ? e.cycle * 2 - 1 : e.cycle * 2;
const when = (e: Pick<MatchEvent, 'phase' | 'cycle'>) =>
  `${e.phase === 'night' ? 'night' : 'day'} ${e.cycle}`;

/** The last event says how it ended; the phase after it is not a day more. */
const lastOrder = (events: readonly MatchEvent[]) =>
  Math.max(
    1,
    ...events.filter((e) => e.phase !== 'ended').map((e) => orderOf(e)),
  );

export function deathsIn(events: readonly MatchEvent[]): Map<string, Death> {
  const deaths = new Map<string, Death>();
  const dies = (seat: string, e: MatchEvent, how: Death['how']) => {
    if (!deaths.has(seat))
      deaths.set(seat, { at: when(e), order: orderOf(e), how });
  };
  for (const e of events) {
    if (e.type !== 'death') continue;
    if (e.died)
      dies(e.seat, e, e.cause === 'execution' ? 'executed' : 'killed');
    if (e.haunt) dies(e.haunt, e, 'killed');
  }
  return deaths;
}

/**
 * How near the loser came, from 0 to 1. A Good win is closer the fewer are
 * left alive; an Evil win, the nearer the Horror once came to execution. A
 * Jester beats both sides: the closer the nearer of them was.
 */
function closeness(
  seats: readonly LogSeat[],
  events: readonly MatchEvent[],
  winner: WinningSide,
  horrors: readonly string[],
  alive: number,
): number {
  const few = 1 - Math.max(0, alive - 2) / Math.max(1, seats.length - 3);
  if (winner === 'good') return few;
  const share = events.flatMap((e) =>
    e.type === 'ballot' && horrors.includes(e.target) && e.needed
      ? [Math.min(1, e.count / e.needed)]
      : [],
  );
  const caught = 0.2 + 0.8 * Math.max(0, ...share);
  return winner === 'evil' ? caught : Math.max(few, caught);
}

type Dusk = {
  order: number;
  /** The chance each player gives the real Horror, 0 to 1. */
  chance: Map<string, number>;
};
function dusks(
  events: readonly MatchEvent[],
  horrors: readonly string[],
): Dusk[] {
  return events.flatMap((e) =>
    e.type === 'beliefs'
      ? [
          {
            order: orderOf(e),
            chance: new Map(
              e.seats.map((s) => [
                s.seat,
                Math.max(
                  0,
                  ...s.top
                    .filter((x) => horrors.includes(x.seat))
                    .map((x) => x.chance),
                ),
              ]),
            ),
          },
        ]
      : [],
  );
}

/**
 * How often the lead changed hands, from 0 to 1. Good leads at a dusk when
 * the living who are not Evil give the real Horror better than even chances;
 * a side that wins from behind makes one change more.
 */
function comebacks(
  seats: readonly LogSeat[],
  nights: readonly Dusk[],
  deaths: Map<string, Death>,
  winner: WinningSide,
): number {
  const leads = nights.map(({ order, chance }) => {
    const town = seats.filter(
      (s) => s.side !== 'evil' && (deaths.get(s.id)?.order ?? 1e9) > order,
    );
    return mean(town.map((s) => chance.get(s.id) ?? 0)) >= 0.5
      ? 'good'
      : 'evil';
  });
  // Nobody has found anything before the first day.
  const line = ['evil', ...leads, winner];
  const changes = line.filter((x, i) => i && x !== line[i - 1]).length;
  return changes / 3;
}

/** Whether a yes or a no was what the voter's side needs, or null. */
function helps(voter: LogSeat, target: LogSeat, yes: boolean): boolean | null {
  if (voter.side === 'neutral')
    // A Neutral player has a person to doom or to protect, or no side to take.
    return voter.charge === target.id
      ? yes === (voter.role === 'executioner')
      : null;
  // Both sides lose when the Jester is executed.
  if (target.role === 'jester') return !yes;
  return voter.side === 'evil'
    ? yes === (target.side !== 'evil')
    : yes === (target.side === 'evil');
}

/** Whether a choice is something done, and not a chance let go by. */
const acts = (e: MatchEvent): boolean =>
  (e.type === 'visit' && e.targets.length > 0) ||
  (e.type === 'say' && !!e.claim) ||
  (e.type === 'nominate' && !!e.target) ||
  (e.type === 'vote' && e.yes !== null) ||
  (e.type === 'declare' && !!e.target);

/** What the game was like for each seat, seat 1 first. */
export function statsOf(
  seats: readonly LogSeat[],
  events: readonly MatchEvent[],
  ending: Ending | { kind: 'stopped' },
): SeatStats[] {
  const deaths = deathsIn(events);
  const known = new Map(seats.map((s) => [s.id, s]));
  const winner = ending.kind === 'won' ? ending.winner : null;
  const horrors = seats
    .filter((s) => roleOf(s.role)?.team === 'demon')
    .map((s) => s.id);
  const last = lastOrder(events);
  const nights = dusks(events, horrors);
  const alive = seats.filter((s) => !deaths.has(s.id)).length;
  const shared = winner && {
    close: closeness(seats, events, winner, horrors, alive),
    turns: comebacks(seats, nights, deaths, winner),
  };
  return seats.map((s) => {
    const mine = events.filter(
      (e): e is Extract<MatchEvent, { choice: { random: boolean } }> =>
        'seat' in e &&
        e.seat === s.id &&
        ['visit', 'nominate', 'vote', 'declare', 'say'].includes(e.type),
    );
    const answers = events.filter(
      (e) => e.type === 'tell' && e.seat === s.id && e.true !== undefined,
    );
    // The last word on each ballot is the vote that counts.
    const votes = events.flatMap((e) =>
      e.type === 'ballot'
        ? [
            e.yes.includes(s.id)
              ? helps(s, known.get(e.target)!, true)
              : e.no.includes(s.id)
                ? helps(s, known.get(e.target)!, false)
                : null,
          ]
        : [],
    );
    const counted = votes.filter((v) => v !== null);
    const death = deaths.get(s.id);
    const busy = new Set(mine.filter(acts).map(orderOf)).size;
    const found = nights.map((d) => d.chance.get(s.id) ?? 0);
    const town = mean(
      seats
        .filter((x) => x.side !== 'evil')
        .map((x) => nights.at(-1)?.chance.get(x.id) ?? 0),
    );
    return {
      id: s.id,
      alive: !death,
      died: death?.at ?? '',
      how: death?.how ?? '',
      won:
        ending.kind !== 'won'
          ? null
          : s.side === 'neutral'
            ? ending.neutral.includes(s.id)
            : s.side === ending.winner,
      choices: mine.length,
      random: mine.filter((e) => e.choice.random).length,
      told: answers.length,
      toldTrue: answers.filter((e) => e.type === 'tell' && e.true).length,
      votes: counted.length,
      votesHelped: counted.filter(Boolean).length,
      enjoyment: shared
        ? enjoyment({
            close: outOfTen(shared.close),
            doing: outOfTen(busy / last),
            alive: outOfTen((death?.order ?? last) / last),
            // Good and Neutral players: how sure they became of the Horror.
            // Evil ones: how far from it the others were kept.
            informed: outOfTen(
              s.side === 'evil' ? 1 - town : Math.max(0, ...found),
            ),
            turns: outOfTen(shared.turns),
          })
        : null,
    };
  });
}

/** The same for the whole table: the players' own, on average. */
export function gameEnjoyment(stats: readonly SeatStats[]): Enjoyment | null {
  const all = stats.flatMap((s) => (s.enjoyment ? [s.enjoyment] : []));
  if (!all.length) return null;
  const parts = Object.fromEntries(
    PARTS.map((p) => [p, tenth(mean(all.map((e) => e.parts[p])))]),
  ) as Record<EnjoymentPart, number>;
  return { score: tenth(mean(all.map((e) => e.score))), parts };
}
