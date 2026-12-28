// The committed report on what public evidence would change
// (docs/storyteller-public-influence.md), from games between CPU players.
// Offline only.
import type { Observation } from './observe.ts';
import { CLASS_NAMES } from './report.ts';
import { SOCIAL_CAP } from './lean.ts';
import type { Scene } from './shadow.ts';
import { CLASSES } from './types.ts';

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
export type TrialGroup = { name: string; games: readonly TrialGame[] };

const later = (games: readonly TrialGame[]) =>
  games.flatMap((g) =>
    g.scenes
      .filter((s) => s.category !== 'first-night')
      .map((scene) => ({ seed: g.seed, scene })),
  );
const weighed = (s: Scene) => s.lean.why === 'kept' || s.lean.why === 'changed';
const mean = (n: number, of: number) => (of ? (n / of).toFixed(2) : 'none');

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
  const most = Math.max(
    0,
    ...games.flatMap((g) =>
      g.scenes.flatMap((s) => s.lean.pool.map((l) => l.difference)),
    ),
  );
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
    'Each is a Librarian or Teacher clue given after the table has talked. The',
    'AI Storyteller made every one of them by its mechanics alone; the last two',
    'columns say what evidence would have done.',
    '',
    '- **Impaired**: the answer follows the neutral rule and is never weighed.',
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

export const influenceHead = [
  '<!-- GENERATED by scripts/generate-influence-report.mjs. Do not edit by hand. -->',
  '',
  '# Public influence report',
  '',
  'What public evidence would change about the clues the AI Storyteller gives',
  '([public-claims.md](public-claims.md)). Nothing here runs at a live table.',
  '',
  'After a first night, a Librarian or Teacher learns again only on a night',
  'that follows a won Night Rite. Games between CPU players have none, so the',
  'games marked **won every day** play each night after the first as if the',
  'Night Rite had just been won: the most choices a real table could ever',
  'offer, not what one would.',
  '',
];
