// What each player did in a finished AI game, and how much they are likely to
// have enjoyed it. Everything here is counted from the game's own events.
import type { LogSeat } from './entries.ts';
import { scored, type Enjoyment } from './enjoyment.ts';
import type { Ending, MatchEvent, Weighed } from './events.ts';
import { deathsIn, helps, partsOf, storyOf } from './parts.ts';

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
  /** Choices made, and how many of them were drawn at random or a hunch. */
  choices: number;
  random: number;
  hunches?: number;
  /** Answers their ability gave them, and how many were so. */
  told: number;
  toldTrue: number;
  /** Votes given on somebody, and how many were what their side needs. */
  votes: number;
  votesHelped: number;
  /** Null for a game that has no winner. */
  enjoyment: Enjoyment | null;
};

/** The events a player chose. */
const CHOICES: readonly MatchEvent['type'][] = [
  'visit',
  'nominate',
  'vote',
  'declare',
  'join',
  'refuse',
  'say',
];
/** What the game was like for the table and for each seat, seat 1 first. */
export function statsOf(
  seats: readonly LogSeat[],
  events: readonly MatchEvent[],
  ending: Ending | { kind: 'stopped' },
): { seats: SeatStats[]; enjoyment: Enjoyment | null } {
  const deaths = deathsIn(events);
  const known = new Map(seats.map((s) => [s.id, s]));
  const felt =
    ending.kind === 'won'
      ? scored(partsOf(storyOf(seats, events, ending.winner)))
      : null;
  const list = seats.map((s, i) => {
    const mine = events.filter(
      (e): e is Extract<MatchEvent, { choice: Weighed }> =>
        'seat' in e && e.seat === s.id && CHOICES.includes(e.type),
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
    return {
      id: s.id,
      alive: !death,
      died: death?.at ?? '',
      how: death?.how ?? ('' as const),
      won:
        ending.kind !== 'won'
          ? null
          : s.side === 'neutral'
            ? ending.neutral.includes(s.id)
            : s.side === ending.winner,
      choices: mine.length,
      random: mine.filter((e) => e.choice.random).length,
      hunches: mine.filter((e) => e.choice.hunch).length,
      told: answers.length,
      toldTrue: answers.filter((e) => e.type === 'tell' && e.true).length,
      votes: counted.length,
      votesHelped: counted.filter(Boolean).length,
      enjoyment: felt?.seats[i] ?? null,
    };
  });
  return { seats: list, enjoyment: felt?.table ?? null };
}
