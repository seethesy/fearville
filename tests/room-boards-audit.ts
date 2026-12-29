import { createHash } from 'node:crypto';
import {
  readBoard,
  shapeText,
  type RoomBoard,
  type SealBoard,
  type SoulsBoard,
} from '../lib/puzzles/boards/boards.ts';
import {
  inBand,
  ROOM_LEVELS,
  type Band,
  type Deal,
  type DealNotes,
  type RoomLevel,
} from '../lib/puzzles/boards/dealing.ts';
import {
  gridOf,
  isGroup,
  isPath,
  type Cell,
} from '../lib/puzzles/boards/mask.ts';
import { outlineName } from '../lib/puzzles/boards/silhouettes.ts';
import { likeness } from '../lib/puzzles/boards/variety.ts';
import { dealSeal, SEAL_LEVELS } from '../lib/puzzles/seal/deal.ts';
import { sealEffort } from '../lib/puzzles/seal/effort.ts';
import { maskOf, sealOf } from '../lib/puzzles/seal/rules.ts';
import { divisions } from '../lib/puzzles/seal/solver.ts';
import { complete } from '../lib/puzzles/souls/completion.ts';
import { connect, noPaths } from '../lib/puzzles/souls/connect.ts';
import { dealSouls, SOULS_LEVELS } from '../lib/puzzles/souls/deal.ts';
import { endsOf, soulsEffort } from '../lib/puzzles/souls/effort.ts';
import { holds } from './seal-oracle.ts';

// Deals many boards of Lost Souls and Seal of Warding and says what they are
// like and what is wrong with them. The tests run it on a few seeds and
// `scripts/generate-room-boards-report.mjs` on a thousand for every level.

type AnyDeal = Deal<RoomBoard, Cell[][], { effort: number }>;
export type Game = 'souls' | 'seal';
type Subject = {
  bands: Record<RoomLevel, Band>;
  deal(seed: string, level: RoomLevel): AnyDeal;
  /** Why the answer is none, by a replay that shares nothing with the dealer. */
  replay(board: RoomBoard, answer: Cell[][]): string | undefined;
  effort: (board: RoomBoard) => Record<string, number> | undefined;
  /** What the board asks for: pairs of souls, or the rules it has. */
  asks(board: RoomBoard): string[];
  /** Work of one search for an answer. */
  work(board: RoomBoard): number;
};

function replaySouls(board: SoulsBoard, answer: Cell[][]) {
  const { grid } = readBoard(board);
  const used = answer.flat();
  if (new Set(used).size !== used.length) return 'two paths share a square';
  for (const [i, { soul, grave }] of board.pairs.entries()) {
    const path = answer[i];
    if (!path || !isPath(grid, path)) return 'a path has a gap';
    if (path[0] !== soul || path.at(-1) !== grave) return 'a soul is not led';
  }
  // And once more as a player: from the graves, the last pair first.
  let paths = noPaths(board);
  for (const path of answer.toReversed()) {
    const verdict = connect(board, paths, {
      revision: paths.revision,
      path: path.toReversed(),
    });
    if (verdict.kind !== 'accepted') return `a path is ${verdict.kind}`;
    paths = verdict.paths;
  }
  return paths.routes.every(Boolean) ? undefined : 'it does not end';
}
function replaySeal(board: SealBoard, answer: Cell[][]) {
  const { grid } = readBoard(board);
  const stones = answer.flat();
  if (
    stones.length !== grid.cells.length ||
    new Set(stones).size !== stones.length
  )
    return 'the wards do not cover the stones once';
  if (!answer.every((ward) => isGroup(grid, ward))) return 'a ward is apart';
  return holds(board, answer) ? undefined : 'a rule is broken';
}
const RULES = ['sigils', 'shapes', 'echo', 'size', 'numbers', 'outlines'];
const bandsOf = (levels: Record<RoomLevel, { band: Band }>) =>
  Object.fromEntries(
    ROOM_LEVELS.map((level) => [level, levels[level].band]),
  ) as Record<RoomLevel, Band>;

export const SUBJECTS: Record<Game, Subject> = {
  souls: {
    bands: bandsOf(SOULS_LEVELS),
    deal: dealSouls,
    replay: (board, answer) => replaySouls(board as SoulsBoard, answer),
    effort: (board) => soulsEffort(board as SoulsBoard),
    asks: (board) => [`${(board as SoulsBoard).pairs.length} pairs`],
    work(board) {
      return complete(gridOf(board.mask), endsOf(board as SoulsBoard)).work;
    },
  },
  seal: {
    bands: bandsOf(SEAL_LEVELS),
    deal: dealSeal,
    replay: (board, answer) => replaySeal(board as SealBoard, answer),
    effort: (board) => sealEffort(board as SealBoard),
    asks(raw) {
      const board = raw as SealBoard;
      return RULES.filter((rule) => rule in board).map((rule) =>
        rule === 'shapes' ? board.shapes!.from : rule,
      );
    },
    work: (board) => divisions(sealOf(board as SealBoard)).work,
  },
};

/** Counts of each name, the most frequent first. */
export type Counts = Record<string, number>;
const countsOf = (names: string[]): Counts => {
  const counts: Counts = {};
  for (const name of names) counts[name] = (counts[name] ?? 0) + 1;
  return Object.fromEntries(
    Object.entries(counts).sort(
      (a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1),
    ),
  );
};
/** The middle, the ninth tenth, the 99th hundredth and the most. */
export type Spread = [number, number, number, number];
const spreadOf = (values: number[]): Spread => {
  const sorted = values.toSorted((a, b) => a - b);
  return [0.5, 0.9, 0.99, 1].map(
    (share) =>
      sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))],
  ) as Spread;
};
export type Row = {
  game: Game;
  level: RoomLevel;
  boards: number;
  /** What is wrong with single boards, with their seeds. */
  broken: string[];
  /** Boards that are like an earlier one: turned, mirrored or renamed. */
  alike: number;
  /** Boards that came out of the reserve. */
  reserve: number;
  refused: Counts;
  outlines: Counts;
  sizes: Counts;
  asks: Counts;
  /** Shapes of wards in the answers; none for Lost Souls. */
  shapes: number;
  effort: Spread;
  /** The middle of everything the effort is made of. */
  signals: Record<string, number>;
  tries: Spread;
  work: Spread;
  ms: Spread;
  slowest: { seed: string; ms: number }[];
  /** One text for all the boards, equal for two runs that dealt the same. */
  digest: string;
  /** The first board with the middle effort, to show what the level is. */
  example: { seed: string; board: RoomBoard; effort: Record<string, number> };
};

/** One dealt board and all that was found out about it. */
export type Dealt = {
  seed: string;
  /** Nothing else is known of a deal that failed. */
  wrong?: string;
  board?: RoomBoard;
  effort?: Record<string, number>;
  shapes: string[];
  notes: DealNotes;
  work: number;
  ms: number;
};
export function dealAll(
  game: Game,
  level: RoomLevel,
  seeds: readonly string[],
  subject: Subject = SUBJECTS[game],
): Dealt[] {
  const band = SUBJECTS[game].bands[level];
  return seeds.map((seed) => {
    const started = performance.now();
    let deal: AnyDeal;
    try {
      deal = subject.deal(seed, level);
    } catch (error) {
      const notes = { tries: 0, refused: {}, reserve: false };
      return { seed, wrong: String(error), shapes: [], notes, work: 0, ms: 0 };
    }
    const ms = performance.now() - started;
    const { board, answer, notes } = deal;
    // The effort is measured again on the board alone, whatever the dealer says.
    const effort = subject.effort(board);
    const wrong =
      subject.replay(board, answer) ??
      (effort
        ? inBand(effort.effort, band)
          ? undefined
          : `its effort is ${effort.effort}`
        : 'it has no answer');
    const shapes =
      game === 'seal' ? answer.map((ward) => shapeText(maskOf(ward))) : [];
    const work = subject.work(board);
    return { seed, wrong, board, effort, shapes, notes, work, ms };
  });
}
export const digestOf = (dealt: readonly Dealt[]) =>
  createHash('sha256')
    .update(JSON.stringify(dealt.map(({ board }) => board)))
    .digest('hex')
    .slice(0, 16);

export function rowOf(
  game: Game,
  level: RoomLevel,
  dealt: readonly Dealt[],
): Row {
  const kept = dealt.flatMap(({ board, effort, ...rest }) =>
    board && effort ? [{ ...rest, board, effort }] : [],
  );
  const boards = kept.map(({ board }) => board);
  const effort = spreadOf(kept.map((each) => each.effort.effort));
  const refused: Counts = {};
  for (const { notes } of kept)
    for (const [why, times] of Object.entries(notes.refused))
      refused[why] = (refused[why] ?? 0) + times;
  return {
    game,
    level,
    boards: dealt.length,
    broken: dealt.flatMap(({ seed, wrong }) =>
      wrong ? [`${seed}: ${wrong}`] : [],
    ),
    alike:
      boards.length - new Set(boards.map((board) => likeness(board).text)).size,
    reserve: kept.filter(({ notes }) => notes.reserve).length,
    refused,
    outlines: countsOf(boards.map(({ mask }) => outlineName(mask))),
    sizes: countsOf(
      boards.map(({ mask }) =>
        [mask.length, mask[0].length].sort((a, b) => a - b).join(' by '),
      ),
    ),
    asks: countsOf(boards.flatMap((board) => SUBJECTS[game].asks(board))),
    shapes: new Set(kept.flatMap(({ shapes }) => shapes)).size,
    effort,
    signals: Object.fromEntries(
      Object.keys(kept[0].effort).map((name) => [
        name,
        spreadOf(kept.map((each) => each.effort[name]))[0],
      ]),
    ),
    tries: spreadOf(kept.map(({ notes }) => notes.tries)),
    work: spreadOf(kept.map(({ work }) => work)),
    ms: spreadOf(kept.map(({ ms }) => ms)),
    slowest: kept.toSorted((a, b) => b.ms - a.ms).slice(0, 3),
    digest: digestOf(dealt),
    example: kept.find((each) => each.effort.effort === effort[0])!,
  };
}
export const audit = (
  game: Game,
  level: RoomLevel,
  seeds: readonly string[],
  subject?: Subject,
) => rowOf(game, level, dealAll(game, level, seeds, subject));

/** What a healthy dealer keeps to, as shares of the boards dealt. */
export const LIMITS = {
  /** Boards like an earlier one; small boards repeat sooner. */
  alike: { 1: 0.2, 2: 0.1, 3: 0.04, 4: 0.04 },
  reserve: 0.08,
  /** Every kind of outline, and every rule or number of pairs. */
  outline: 0.05,
  ask: { souls: 0.1, seal: 0.08 },
  /** Kinds of outline, board sizes, and shapes of wards at each level. */
  outlines: 4,
  sizes: 3,
  shapes: { 1: 6, 2: 12, 3: 15, 4: 25 },
} as const;
const ASKS: Record<Game, Record<RoomLevel, string[]>> = {
  souls: {
    1: ['2 pairs', '3 pairs'],
    2: ['3 pairs', '4 pairs'],
    3: ['4 pairs', '5 pairs'],
    4: ['5 pairs', '6 pairs', '7 pairs'],
  },
  seal: Object.fromEntries(
    ROOM_LEVELS.map((level) => [
      level,
      ['set', 'bank', ...RULES.filter((rule) => rule !== 'shapes')],
    ]),
  ) as Record<RoomLevel, string[]>,
};
/** What the rows of one game, from level 1 up, say against its dealer. */
export function problems(rows: readonly Row[]): string[] {
  const found: string[] = [];
  // A share of a small sample is mostly chance (3 of 60 boards, where 5 are
  // expected), so there each kind only has to turn up.
  const least = (boards: number, share: number) =>
    boards < 500 ? 1 : boards * share;
  let before = -Infinity;
  for (const row of rows) {
    const { game, level, boards } = row;
    const say = (what: string) => found.push(`${game} ${level}: ${what}`);
    for (const each of row.broken) say(each);
    if (row.alike > boards * LIMITS.alike[level])
      say(`${row.alike} of ${boards} boards are like another`);
    if (row.reserve > boards * LIMITS.reserve)
      say(`${row.reserve} of ${boards} boards are from the reserve`);
    if (Object.keys(row.outlines).length < LIMITS.outlines)
      say('an outline is missing');
    for (const [name, count] of Object.entries(row.outlines))
      if (count < least(boards, LIMITS.outline)) say(`few boards are ${name}`);
    if (Object.keys(row.sizes).length < LIMITS.sizes) say('few board sizes');
    for (const ask of ASKS[game][level])
      if ((row.asks[ask] ?? 0) < least(boards, LIMITS.ask[game]))
        say(`few boards have ${ask}`);
    if (game === 'seal' && row.shapes < LIMITS.shapes[level])
      say(`its wards have only ${row.shapes} shapes`);
    if (row.effort[0] <= before) say('its middle effort is not above the last');
    before = row.effort[0];
  }
  return found;
}
/** What is wrong with a reserve: a board out of its band, or one kept twice. */
export function reserveProblems(
  game: Game,
  reserve: Record<RoomLevel, readonly RoomBoard[]>,
): string[] {
  const { effort, bands } = SUBJECTS[game];
  const seen = new Set<string>();
  return ROOM_LEVELS.flatMap((level) =>
    reserve[level].flatMap((board, i) => {
      const name = `${game} ${level}, board ${i + 1}`;
      const { text } = likeness(board);
      if (seen.has(text)) return [`${name}: it is like another`];
      seen.add(text);
      try {
        readBoard(board);
        const measured = effort(board);
        if (!measured) return [`${name}: it has no answer`];
        return inBand(measured.effort, bands[level])
          ? []
          : [`${name}: its effort is ${measured.effort}`];
      } catch (error) {
        return [`${name}: ${String(error)}`];
      }
    }),
  );
}

const percent = (part: number, whole: number) =>
  `${Math.round((100 * part) / whole)}%`;
const shares = (counts: Counts, whole: number) =>
  Object.entries(counts)
    .map(([name, count]) => `${name} ${percent(count, whole)}`)
    .join(', ');
const round = (value: number) => Math.round(value * 10) / 10;
const table = (head: string[], rows: (string | number)[][]) =>
  [head, head.map(() => '---'), ...rows]
    .map((row) => `| ${row.join(' | ')} |`)
    .join('\n');
/** A board as text: what a player sees of it and nothing of an answer. */
function drawn(board: RoomBoard) {
  const at = new Map<Cell, string>();
  const below: string[] = [];
  if (board.game === 'souls')
    board.pairs.forEach(({ soul, grave }, i) => {
      at.set(soul, 'abcdefg'[i]);
      at.set(grave, 'ABCDEFG'[i]);
    });
  else {
    const shape = (mask: readonly string[]) => mask.join('/');
    for (const { sigil, cells } of board.sigils ?? [])
      for (const cell of cells) at.set(cell, sigil === 'sun' ? 'n' : sigil[0]);
    if (board.shapes)
      below.push(
        `${board.shapes.from}: ${board.shapes.list.map(shape).join('  ')}`,
      );
    if (board.echo) below.push('echo');
    if (board.size) below.push(`size: ${board.size}`);
    for (const { cell, size } of board.numbers ?? [])
      below.push(`number at ${cell}: ${size}`);
    for (const clue of board.outlines ?? [])
      below.push(`outline at ${clue.cell}: ${shape(clue.shape)}`);
  }
  const rows = board.mask.map((row, y) =>
    row
      .split('')
      .map((square, x) =>
        square === '.' ? ' ' : (at.get(`${x}:${y}` as Cell) ?? '.'),
      )
      .join(' '),
  );
  return ['```text', ...rows, ...below, '```'].join('\n');
}
const TITLES: Record<Game, string> = {
  souls: 'Lost Souls',
  seal: 'Seal of Warding',
};
/** The report on both games; `same` says that a second run dealt the same. */
export function report(rows: readonly Row[], same: boolean) {
  const section = (game: Game) => {
    const own = rows.filter((row) => row.game === game);
    const { bands } = SUBJECTS[game];
    const signals = Object.keys(own[0].signals).filter(
      (name) => name !== 'effort',
    );
    return `## ${TITLES[game]}

### Levels

${table(
  ['Level', 'Effort allowed', 'Middle', '90%', 'Most', ...signals],
  own.map(({ level, effort, signals: middle }) => [
    level,
    bands[level].join(' to '),
    round(effort[0]),
    round(effort[1]),
    round(effort[3]),
    ...signals.map((name) => round(middle[name])),
  ]),
)}

### Variety

${own
  .map(
    (row) =>
      `- Level ${row.level}: ${percent(row.alike, row.boards)} are like an earlier board. Outlines: ${shares(row.outlines, row.boards)}. Sides: ${shares(row.sizes, row.boards)}. ${game === 'souls' ? 'Pairs' : 'Rules'}: ${shares(row.asks, row.boards)}.${row.shapes ? ` Shapes of wards: ${row.shapes}.` : ''}`,
  )
  .join('\n')}

### Cost

Middle, 99% and most of all boards.

${table(
  [
    'Level',
    'Boards tried',
    'Work of one search',
    'Milliseconds',
    'Reserve',
    'Slowest seeds',
  ],
  own.map((row) => [
    row.level,
    ...[row.tries, row.work, row.ms].map((all) =>
      [all[0], all[2], all[3]].map(Math.round).join(', '),
    ),
    percent(row.reserve, row.boards),
    row.slowest.map(({ seed, ms }) => `${seed} (${Math.round(ms)})`).join(', '),
  ]),
)}

Why boards were passed over, for each board dealt:

${own
  .map(
    (row) =>
      `- Level ${row.level}: ${Object.entries(row.refused)
        .sort((a, b) => b[1] - a[1])
        .map(([why, times]) => `${why} ${round(times / row.boards)}`)
        .join(', ')}.`,
  )
  .join('\n')}

### An example of each level

${own
  .map(({ level, example }) => {
    const parts = signals
      .filter((name) => example.effort[name])
      .map((name) => `${name} ${round(example.effort[name])}`);
    return `Level ${level}, seed \`${example.seed}\`: effort ${example.effort.effort}${parts.length ? ` (${parts.join(', ')})` : ''}.\n\n${drawn(example.board)}`;
  })
  .join('\n\n')}`;
  };
  const wrong = (['souls', 'seal'] as const).flatMap((game) =>
    problems(rows.filter((row) => row.game === game)),
  );
  return `<!-- GENERATED by scripts/generate-room-boards-report.mjs. Do not edit. -->

# Boards of Lost Souls and Seal of Warding

Offline report on ${rows[0].boards} boards for each level of both games, dealt from seeds that were not used to set the levels. Every board was read back, its answer was replayed by rules written apart from the dealer's, and its effort was measured again. ${same ? 'A second run dealt the same boards.' : 'A second run dealt other boards, which must not happen.'} Times are from the machine that wrote this and only compare with each other.

${wrong.length ? `**Outside the limits in \`tests/room-boards-audit.ts\`:**\n\n${wrong.map((each) => `- ${each}`).join('\n')}` : 'Nothing is outside the limits in `tests/room-boards-audit.ts`.'}

The effort of a board is counted from a model of a careful player and not from its size. The cutoffs between the levels come from measuring boards of every size, so that no two levels share an effort and the middle board of each takes clearly more than the one below. They have not been compared with how people solve these boards.

- **Lost Souls** (\`lib/puzzles/souls/effort.ts\`): \`traps\` are direct routes that look right and leave no answer, \`clashes\` are pairs that cannot both go straight, \`detour\` is how many more squares the shortest answer needs, and \`wrong\` is how many routes the player takes back. Effort is traps + detour + 2 for each clash + 2 for each wrong route.
- **Seal of Warding** (\`lib/puzzles/seal/effort.ts\`): \`crowd\` is how many wards could cover a stone, \`choices\` are wards that cannot be deduced, \`weighing\` counts the ways at those choices in doublings, \`wrong\` is how many wards the player takes back, and \`answers\` is how many divisions there are, counted up to 20. Effort is a quarter of the crowd + weighing + 2 for each wrong ward.

${section('souls')}

${section('seal')}
`;
}
