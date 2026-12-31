// The larger run behind docs/storyteller-public-influence.md: too many games
// for the test that writes the report again, so what each came to is kept in
// tests/fixtures/influence-runs.json by a command of its own. Offline only.
import type { Pair, PairedGame, PairGroup } from './influence-report.ts';

/** One game in which the Night Rite was won by chance, as numbers. */
export type ChanceRow = [
  /** The Night Rite was won: 1 or 0. */
  won: number,
  /** Clue choices given after the first day, and what became of them. */
  choices: number,
  impaired: number,
  weighed: number,
  changed: number,
];
export type ChanceGroup = {
  name: string;
  /** The chance to win the Night Rite on each night it is open. */
  chance: number;
  /** One for each game, in the order of its seed. */
  games: ChanceRow[];
};
type SideRow = [
  good: number,
  minutes: number,
  clues: number,
  disputed: number,
  weighed: number,
  changed: number,
  faults: number,
];
/** A matched pair as numbers: alone, with evidence, and whether they differ. */
export type PairRow = [alone: SideRow, evidence: SideRow, same: number];
export type InfluenceRecord = {
  /** How the file is made. */
  command: string;
  /** Players in every game. */
  seats: number;
  chances: ChanceGroup[];
  pairs: { name: string; pairs: PairRow[] }[];
};

const sideRow = (g: PairedGame): SideRow => [
  Number(g.good),
  Math.round(g.minutes * 100) / 100,
  g.clues,
  g.disputed,
  g.weighed,
  g.changed,
  g.faults,
];
const sideOf = ([
  good,
  minutes,
  clues,
  disputed,
  weighed,
  changed,
  faults,
]: SideRow): PairedGame => ({
  good: !!good,
  minutes,
  clues,
  disputed,
  weighed,
  changed,
  faults,
});
export const pairRow = (p: Pair): PairRow => [
  sideRow(p.alone),
  sideRow(p.with),
  Number(p.same),
];
/** The recorded pairs as the report compares them. */
export const recordedPairs = (r: InfluenceRecord): PairGroup[] =>
  r.pairs.map(({ name, pairs }) => ({
    name,
    pairs: pairs.map(([alone, evidence, same]) => ({
      alone: sideOf(alone),
      with: sideOf(evidence),
      same: !!same,
    })),
  }));

/**
 * Whether the games still go the way they were recorded, judged by the first
 * ones of each kind played again now. When they do not, the record says
 * nothing of today's rules.
 */
export const stands = (
  r: InfluenceRecord,
  again: Pick<InfluenceRecord, 'chances' | 'pairs'>,
): boolean =>
  again.chances.every(({ name, chance, games }) => {
    const kept = r.chances.find((c) => c.name === name && c.chance === chance);
    return (
      JSON.stringify(kept?.games.slice(0, games.length)) ===
      JSON.stringify(games)
    );
  }) &&
  again.pairs.every(({ name, pairs }) => {
    const kept = r.pairs.find((p) => p.name === name);
    return (
      JSON.stringify(kept?.pairs.slice(0, pairs.length)) ===
      JSON.stringify(pairs)
    );
  });

const each = (games: readonly ChanceRow[], at: 1 | 2 | 3 | 4) =>
  games.reduce((n, g) => n + g[at], 0) / Math.max(1, games.length);
/** How many choices there are to weigh in a game, at the least and the most. */
export function choicesInGame({ chances }: InfluenceRecord): [number, number] {
  const all = chances.map((c) => each(c.games, 3));
  return all.length ? [Math.min(...all), Math.max(...all)] : [0, 0];
}

/** How often a clue follows the table's talk where Night Rites are won. */
export function chanceReport(r: InfluenceRecord, needed: number): string[] {
  const [, most] = choicesInGame(r);
  const given = Math.max(0, ...r.chances.map((c) => each(c.games, 1)));
  return [
    '## How often a clue follows the talk',
    '',
    'The Night Rite as the game has it: it opens on the second night, stays open',
    'until it is won, and is won once. The night after, each Librarian and',
    'Teacher learns again. Games between CPU players have no puzzles, so each',
    'night it is open is won with the chance the table gives.',
    '',
    '- **Choices**: Librarian and Teacher clues given after a day of public talk.',
    '- **To weigh**: those with near ties and a divided table, the only ones what',
    '  was said could move.',
    '',
    '| Games | Chance each night | Played | Night Rite won | Choices | In a game | Impaired | To weigh | In a game | Changed |',
    '| ----- | ----------------- | ------ | -------------- | ------- | --------- | -------- | -------- | --------- | ------- |',
    ...r.chances.map(({ name, chance, games }) => {
      const sum = (at: 0 | 1 | 2 | 3 | 4) =>
        games.reduce((n, g) => n + g[at], 0);
      return `| ${[
        name,
        `${100 * chance}%`,
        games.length,
        sum(0),
        sum(1),
        each(games, 1).toFixed(2),
        sum(2),
        sum(3),
        each(games, 3).toFixed(2),
        sum(4),
      ].join(' | ')} |`;
    }),
    '',
    most >= needed
      ? `At some of these chances a game gives ${needed} or more to weigh.`
      : `No chance gives a game ${needed} to weigh: ${most.toFixed(2)} at the most, and ${given.toFixed(2)} choices of any kind.`,
    ...(most >= needed
      ? []
      : [
          'A clue that what was said could move hardly ever follows a discussion,',
          'however well a table plays. That alone keeps it off, and clues are not',
          'given more often to change that.',
        ]),
    '',
    'How often real tables win their Night Rite is not known. A finished game’s',
    'record (`games.recap`) keeps how many nights it had and that the AI',
    'Storyteller ran it. It does not keep whether its Night Rite was on',
    '(`rite.config.enabled`) or the night it was completed (`rite.completedNight`).',
  ];
}
