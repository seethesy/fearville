// The committed report on what public evidence would change
// (docs/storyteller-public-influence.md), from games between CPU players.
// Offline only.
import type { Observation } from './observe.ts';
import type { Tally } from './evaluate.ts';
import { CLASS_NAMES, enough, NEEDED_PRECISION } from './report.ts';
import { SOCIAL_CAP } from './lean.ts';
import type { Scene } from './shadow.ts';
import {
  choicesInGame,
  recordedPairs,
  type InfluenceRecord,
} from './influence-record.ts';
import { CLASSES, type StatementClass } from './types.ts';

/** One game of a trial, as the report reads it. */
export type TrialGame = {
  seed: string;
  scenes: readonly Scene[];
  observations: readonly Observation[];
  /** Messages said to everyone. */
  messages: number;
  /** The same game with nobody listening went exactly the same way. */
  unchanged: boolean;
};
export type TrialGroup = {
  name: string;
  games: readonly TrialGame[];
};

const later = (games: readonly TrialGame[]) =>
  games.flatMap((g) =>
    g.scenes
      .filter((s) => s.category !== 'first-night')
      .map((scene) => ({ seed: g.seed, scene })),
  );
const weighed = (s: Scene) => s.lean.why === 'kept' || s.lean.why === 'changed';
const mean = (n: number, of: number) => (of ? (n / of).toFixed(2) : 'none');

/** The most evidence added to any clue. */
const largest = (games: readonly TrialGame[]) =>
  Math.max(
    0,
    ...games.flatMap((g) =>
      g.scenes.flatMap((s) => s.lean.pool.map((l) => l.difference)),
    ),
  );

function row({ name, games }: TrialGroup) {
  const all = later(games).map((x) => x.scene);
  const count = (of: (s: Scene) => boolean) => all.filter(of).length;
  const why = (reason: Scene['lean']['why']) =>
    count((s) => !s.impaired && s.lean.why === reason);
  return `| ${[
    name,
    games.length,
    all.length,
    count((s) => s.impaired),
    why('no-options'),
    why('no-budget'),
    why('no-evidence'),
    why('no-close-call'),
    count(weighed),
    count((s) => s.lean.why === 'changed'),
  ].join(' | ')} |`;
}

/** Every pick evidence would have changed, and by exactly how much. */
function changes(groups: readonly TrialGroup[]): string[] {
  const rows = groups.flatMap(({ name, games }) =>
    later(games).flatMap(({ seed, scene }) => {
      const { lean } = scene;
      if (lean.why !== 'changed') return [];
      const of = (id: string | null) => lean.pool.find((l) => l.id === id)!;
      const [from, to] = [of(lean.baseline), of(lean.selected)];
      // `<task>/<seats>/<role>`: the task is in the row already.
      const clue = (id: string) => id.slice(id.indexOf('/') + 1);
      return [
        `| ${name}, ${seed} | \`${scene.task}\` | \`${clue(from.id)}\` | ${from.base.toFixed(3)} | ${from.difference.toFixed(3)} | \`${clue(to.id)}\` | ${to.base.toFixed(3)} | ${to.difference.toFixed(3)} | \`${to.reason}\` |`,
      ];
    }),
  );
  return rows.length
    ? [
        '| Game | Choice | Mechanical pick | Score | Added | With evidence | Score | Added | For |',
        '| ---- | ------ | --------------- | ----- | ----- | ------------- | ----- | ----- | --- |',
        ...rows,
      ]
    : ['None.'];
}

/** What evidence would have changed, had it been allowed to. */
export function shadowReport(groups: readonly TrialGroup[]): string[] {
  const games = groups.flatMap((g) => g.games);
  const said = games.flatMap((g) => g.observations);
  const messages = games.reduce((n, g) => n + g.messages, 0);
  const most = largest(games);
  return [
    '## What was said',
    '',
    `${games.length} games between CPU players, ${messages} messages to everyone. Their words are`,
    'read as Village Square text by the same reader. CPU players write short,',
    'regular sentences, so this says nothing about how well people are read:',
    '[the public claims report](storyteller-public-claims.md) measures that.',
    '',
    '| Statement | Read | For each game |',
    '| --------- | ---- | ------------- |',
    ...CLASSES.map((c) => {
      const n = said.filter((o) => o.class === c).length;
      return `| ${CLASS_NAMES[c]} | ${n} | ${mean(n, games.length)} |`;
    }),
    '',
    '## Clue choices after the first day',
    '',
    'Each is a Librarian or Teacher clue given after the table has talked, in',
    'games without a Night Rite and in games where information roles learn again',
    '**every night**, which no real table can have. The AI Storyteller made every',
    'one of them by its mechanics alone; the last two columns say what evidence',
    'would have done.',
    '',
    '- **Impaired**: the answer need not be true and evidence never moves it.',
    '- **No options**, **no budget**: no legal clue, or the story budget is spent.',
    '- **No evidence**: the table was not divided about anybody.',
    '- **No near tie**: one clue was clearly the best.',
    '- **Weighed**: near ties and evidence. **Changed**: another of the near ties',
    '  would have been given.',
    '',
    '| Games | Played | Choices | Impaired | No options | No budget | No evidence | No near tie | Weighed | Changed |',
    '| ----- | ------ | ------- | -------- | ---------- | --------- | ----------- | ----------- | ------- | ------- |',
    ...groups.map(row),
    '',
    `The most added to any clue was ${most.toFixed(3)}, of ${SOCIAL_CAP.toFixed(3)} allowed. ${
      games.every((g) => g.unchanged)
        ? 'Every game went exactly as it did with nobody listening.'
        : `${games.filter((g) => !g.unchanged).length} games went another way than with nobody listening.`
    }`,
    '',
    '### Every change',
    '',
    'Clues are named by the seats and the role they name.',
    '',
    ...changes(groups),
  ];
}

/** One of the two games of a matched pair, as far as they are compared. */
export type PairedGame = {
  /** Good won. */
  good: boolean;
  /** Minutes of play. */
  minutes: number;
  /** True clues given after the first day, and those naming a disputed player. */
  clues: number;
  disputed: number;
  /** Clue choices with near ties and evidence, and those evidence changed. */
  weighed: number;
  changed: number;
  /** Turns the server could not take. */
  faults: number;
};
export type Pair = {
  /** By the mechanics alone, and with evidence. */
  alone: PairedGame;
  with: PairedGame;
  /** Both games went the same way to the end. */
  same: boolean;
};
export type PairGroup = { name: string; pairs: readonly Pair[] };

const total = (games: readonly PairedGame[], key: keyof PairedGame) =>
  games.reduce((n, g) => n + Number(g[key]), 0);
/** How much more often Good wins with evidence, with its 95% interval. */
export function balance(pairs: readonly Pair[]) {
  const n = pairs.length;
  const more = pairs.filter((p) => p.with.good && !p.alone.good).length;
  const fewer = pairs.filter((p) => p.alone.good && !p.with.good).length;
  if (!n) return { more, fewer, by: 0, low: -1, high: 1 };
  const by = (more - fewer) / n;
  // Never narrower than one game that went the other way would make it.
  const spread =
    (1.96 * Math.sqrt(Math.max(1, more + fewer - (more - fewer) ** 2 / n))) / n;
  return { more, fewer, by, low: by - spread, high: by + spread };
}
const points = (n: number) => (100 * n).toFixed(1);

/** The same games played twice, with evidence and without. */
export function pairReport(groups: readonly PairGroup[]): string[] {
  return [
    '## The same games with evidence',
    '',
    'These games were played twice from the same seed, the second time with',
    'evidence allowed to break near ties. Everything else is the same until the',
    'first clue that differs. In them information roles learn again **every',
    'night**, so evidence has far more to move than a real game would give it.',
    '',
    '| Games | Pairs | Went another way | Clues changed | Good won alone | Good won with it | Only with it | Only alone | Minutes alone | Minutes with it |',
    '| ----- | ----- | ---------------- | ------------- | -------------- | ---------------- | ------------ | ---------- | ------------- | --------------- |',
    ...groups.map(({ name, pairs }) => {
      const alone = pairs.map((p) => p.alone);
      const evidence = pairs.map((p) => p.with);
      const { more, fewer } = balance(pairs);
      return `| ${[
        name,
        pairs.length,
        pairs.filter((p) => !p.same).length,
        total(evidence, 'changed'),
        total(alone, 'good'),
        total(evidence, 'good'),
        more,
        fewer,
        mean(total(alone, 'minutes'), pairs.length),
        mean(total(evidence, 'minutes'), pairs.length),
      ].join(' | ')} |`;
    }),
    '',
    'What it is for is to have clues speak to what the table argues about. Of',
    'the true clues given after the first day, this share named a disputed',
    'player:',
    '',
    '| Games | Alone | With evidence |',
    '| ----- | ----- | ------------- |',
    ...groups.map(({ name, pairs }) => {
      const share = (games: PairedGame[]) =>
        mean(total(games, 'disputed'), total(games, 'clues'));
      return `| ${name} | ${share(pairs.map((p) => p.alone))} | ${share(pairs.map((p) => p.with))} |`;
    }),
  ];
}

/** The least choices a game must offer, on average, for evidence to matter. */
export const NEEDED_CHOICES = 1;
/** The most Good's share of wins may move, either way. */
export const MOST_IMBALANCE = 0.05;

export type Gate = {
  name: string;
  needed: string;
  measured: string;
  passed: boolean;
};
/** What has to be shown before evidence may change a game, and what was. */
export function releaseGates(o: {
  shadow: readonly TrialGroup[];
  /** The larger run, or null when today's rules no longer play it that way. */
  record: InfluenceRecord | null;
  /**
   * The kinds of statement that take a side, on approved messages people
   * wrote and the rules had not seen. Null while there are none.
   */
  sides: Partial<Record<StatementClass, Tally>> | null;
  /** Games people agreed to play with it, and what they said, were reviewed. */
  playtests: boolean;
}): Gate[] {
  const all = o.record ? recordedPairs(o.record).flatMap((g) => g.pairs) : [];
  const games = o.shadow.flatMap((g) => g.games);
  const [fewest, choices] = o.record ? choicesInGame(o.record) : [0, 0];
  const again = 'the larger run has to be recorded again';
  const most = largest(games);
  const { by, low, high } = balance(all);
  const faults = total(
    all.flatMap((p) => [p.alone, p.with]),
    'faults',
  );
  const sides = Object.entries(o.sides ?? {}) as [StatementClass, Tally][];
  return [
    {
      name: 'Statements that take a side are read rightly',
      needed: `${100 * NEEDED_PRECISION}% of each kind`,
      measured:
        sides
          .map(([c, t]) => `${CLASS_NAMES[c]} ${t.right} of ${t.read}`)
          .join(', ') || 'not measured',
      passed: sides.length > 0 && sides.every(([, t]) => enough(t)),
    },
    {
      name: 'They were measured on messages people wrote',
      needed: 'an approved set',
      measured: o.sides ? 'yes' : 'no: there is no such set',
      passed: !!o.sides,
    },
    {
      name: 'Added to one clue at most',
      needed: SOCIAL_CAP.toFixed(2),
      measured: most.toFixed(3),
      passed: most <= SOCIAL_CAP,
    },
    {
      name: 'Clue choices to weigh in a game',
      needed: `${NEEDED_CHOICES} or more on average, however often Night Rites are won`,
      measured: o.record
        ? `${fewest.toFixed(2)} to ${choices.toFixed(2)}`
        : again,
      passed: fewest >= NEEDED_CHOICES,
    },
    {
      name: 'Listening alone changes no game',
      needed: 'every game',
      measured: `${games.filter((g) => g.unchanged).length} of ${games.length}`,
      passed: games.length > 0 && games.every((g) => g.unchanged),
    },
    {
      name: 'The server took every turn',
      needed: 'no stop of its own',
      measured: o.record ? `${faults} stops in ${2 * all.length} games` : again,
      passed: all.length > 0 && !faults,
    },
    {
      name: 'Good wins as often with it',
      needed: `within ${points(MOST_IMBALANCE)} points, with 95% certainty`,
      measured: o.record
        ? `${points(by)} points (${points(low)} to ${points(high)}) in ${all.length} pairs`
        : again,
      passed:
        all.length > 0 && low >= -MOST_IMBALANCE && high <= MOST_IMBALANCE,
    },
    {
      name: 'People played with it and it was reviewed',
      needed: 'opt-in playtests',
      measured: o.playtests ? 'yes' : 'none held',
      passed: o.playtests,
    },
  ];
}
export function gateReport(gates: readonly Gate[]): string[] {
  const open = gates.every((g) => g.passed);
  return [
    '## Release gates',
    '',
    open
      ? 'Every gate passes.'
      : 'Not every gate passes, so what is said changes no game: `INFLUENCE_RELEASED`',
    ...(open
      ? []
      : [
          '(`lib/game/signals/gate.ts`) stays false. A trial can be opened on the',
          'staging site alone, for invited accounts that were told of it.',
        ]),
    '',
    '| Gate | Needed | Measured | Passes |',
    '| ---- | ------ | -------- | ------ |',
    ...gates.map(
      (g) =>
        `| ${g.name} | ${g.needed} | ${g.measured} | ${g.passed ? 'yes' : '**no**'} |`,
    ),
  ];
}

export const influenceHead = [
  '<!-- GENERATED by scripts/generate-influence-report.mjs. Do not edit by hand. -->',
  '',
  '# Public influence report',
  '',
  'What public evidence would change about the clues the AI Storyteller gives',
  '([public-claims.md](public-claims.md)). Nothing here runs at a live table.',
  '',
  'After the first night, a Librarian or Teacher learns again only on the night',
  'after the table has won its Night Rite, which happens once in a game at most.',
  '',
];

/** Where the figures of the larger run come from. */
export const recordNote = (r: InfluenceRecord, fresh: boolean): string[] =>
  fresh
    ? [
        'The two sections that follow, and the gates that rest on them, are a',
        'recorded result: more games than this report can play each time it is',
        'checked. This command plays them all and writes',
        '`tests/fixtures/influence-runs.json`:',
        '',
        '```sh',
        r.command,
        '```',
        '',
        'With the report the first of the pairs, and of the games in which every',
        'Night Rite is won, are played again. They still go the same way.',
        '',
      ]
    : [
        '**Out of date.** The two sections that follow were recorded under other',
        'rules: the same games now go another way. No gate that rests on them',
        'passes until they are recorded again:',
        '',
        '```sh',
        r.command,
        '```',
        '',
      ];
