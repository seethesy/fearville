// What an admin takes away: one game as its two files, or the whole record as
// a summary, two tables and every game's files. Either can have the questions
// for a reader with it (marks.ts). Both are zips, sent as they are made, so
// the size of the record never has to fit in memory.
import { curseName, roleName } from './entries.ts';
import { PART_IDS, PARTS } from './enjoyment.ts';
import { capital, one, plural, rate } from './figures.ts';
import { filterWords, type Filters } from './filters.ts';
import { versionOf } from './log.ts';
import {
  filesOf,
  isOldScore,
  seatRows,
  snapshot,
  type Averages,
  type Figures,
  type GameRow,
  type Line,
  type SeatRow,
} from './library.ts';
import { inWords, logState } from './kept.ts';
import { questionFile } from './marks.ts';
import { speedName } from './settings.ts';
import { pack, zipped, type Packed } from './zip.ts';

// ---------------------------------------------------------------- tables

type Cell = string | number | null | undefined;
/** One cell of a CSV file: quoted when it holds a comma, a quote or a line. */
const cell = (v: Cell) => {
  const text = v === null || v === undefined ? '' : String(v);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
// Excel takes a file for UTF-8 only when it begins with this mark.
const MARK = '\ufeff';
type Columns<T> = readonly (readonly [string, (row: T) => Cell])[];
const csv = <T>(columns: Columns<T>, rows: readonly T[]) =>
  MARK +
  [
    columns.map(([name]) => cell(name)),
    ...rows.map((r) => columns.map(([, of]) => cell(of(r)))),
  ]
    .map((line) => line.join(',') + '\r\n')
    .join('');
const time = (ms: number | null) => (ms ? new Date(ms).toISOString() : '');
const minutes = (ms: number | null) =>
  ms === null ? '' : (ms / 60_000).toFixed(1);
const yes = (n: number | null) => (n === null ? '' : n ? 'yes' : 'no');

/** The score and its parts. An estimate, wherever it is written. */
const scoreColumns = <T extends Averages>(): Columns<T> => [
  ['Enjoyment (estimate)', (r) => r.enjoyment],
  ...PART_IDS.map(
    (p) => [`${PARTS[p].name} (estimate)`, (r: T) => r[p]] as const,
  ),
];
const GAME_COLUMNS: Columns<GameRow> = [
  ['Game', (g) => g.id],
  ['Version', (g) => versionOf(g.script)],
  ['Players', (g) => g.players],
  ['Storyteller style', (g) => capital(g.style)],
  ['Result', (g) => capital(g.state)],
  ['Winner', (g) => g.winner && capital(g.winner)],
  ['Days', (g) => g.day],
  ['Reason', (g) => g.reason],
  ...scoreColumns<GameRow>(),
  [
    'Scored',
    (g) =>
      g.enjoyment === null
        ? ''
        : isOldScore(g)
          ? 'the old way'
          : `formula ${g.formula}`,
  ],
  [
    'Log',
    (g) =>
      logState(g) !== 'none'
        ? 'yes'
        : g.log_gone
          ? `removed ${time(g.log_gone)}`
          : 'never had one',
  ],
  ['Rule checks tried', (g) => g.checks_tried],
  ['Rule checks failed', (g) => g.checks_failed],
  ['Seed', (g) => g.seed],
  ['Speed', (g) => speedName(g.speed)],
  ['Started', (g) => time(g.started)],
  ['Ended', (g) => time(g.ended)],
  ['Real minutes', (g) => minutes(g.real_ms)],
  ['Table minutes', (g) => minutes(g.table_ms)],
  ['Run', (g) => g.run],
  ['Place in run', (g) => g.place],
  ['App version', (g) => g.app],
  ['AI Storyteller version', (g) => g.policy],
  ['Bots version', (g) => g.bots],
];
const SEAT_COLUMNS: Columns<SeatRow> = [
  ['Game', (s) => s.game],
  ['Seat', (s) => s.seat],
  ['Player', (s) => s.name],
  ['Role', (s) => roleName(s.role)],
  ['Curse', (s) => s.curse && curseName(s.curse)],
  ['Side', (s) => capital(s.side)],
  ['Archetype', (s) => s.archetype],
  ['Skill', (s) => s.skill],
  ['Hunches', (s) => s.hunches],
  // An older game's own figure, and never beside the other.
  ['Randomness', (s) => (s.hunches === null ? s.randomness : null)],
  ['Alive at the end', (s) => yes(s.alive)],
  ['Died', (s) => s.died],
  ['How', (s) => s.how],
  ['Won', (s) => yes(s.won)],
  ['Choices', (s) => s.choices],
  ['Drawn at random', (s) => s.random],
  ['Hunches followed', (s) => s.hunched],
  ['Answers', (s) => s.told],
  ['True answers', (s) => s.told_true],
  ['Votes', (s) => s.votes],
  ['Votes that helped their side', (s) => s.votes_helped],
  ...scoreColumns<SeatRow>(),
];
export const gamesCsv = (rows: readonly GameRow[]) => csv(GAME_COLUMNS, rows);
export const seatsCsv = (rows: readonly SeatRow[]) => csv(SEAT_COLUMNS, rows);

// --------------------------------------------------------------- summary

const row = (cells: readonly Cell[]) => `| ${cells.join(' | ')} |`;
const SCORES = ['Enjoyment (estimate)', ...PART_IDS.map((p) => PARTS[p].name)];
const scores = (a: Averages) => [
  one(a.enjoyment),
  ...PART_IDS.map((p) => one(a[p])),
];
const heading = (cells: readonly string[]) => [
  row(cells),
  `|${cells.map(() => '---').join('|')}|`,
];
function lines(
  title: string,
  wins: string,
  list: readonly Line[],
  name: (key: string) => string = (key) => key,
): string[] {
  return [
    `## ${title}`,
    '',
    ...heading([title, 'Games', 'Players', wins, 'Scored', ...SCORES]),
    ...list.map((l) =>
      row([
        name(l.key),
        l.games,
        l.seats,
        rate(l.wins, l.seats, l.games),
        l.scored,
        ...scores(l),
      ]),
    ),
    '',
  ];
}
/** What readers outside the app made of the games. No score has any of it. */
function marks({ marks: list }: Figures): string[] {
  if (!list.length) return [];
  return [
    '## Marks of readers outside the app',
    '',
    'Out of 5. They are no part of the score. The marks of two models or two versions of the questions are never added up.',
    '',
    ...heading([
      'Model',
      'Questions version',
      'Games',
      ...PART_IDS.map((p) => PARTS[p].name),
      'Between readings',
    ]),
    ...list.map((m) =>
      row([
        m.model.replaceAll('|', '\\|'),
        m.questions,
        m.games,
        ...PART_IDS.map((p) => one(m[p])),
        one(m.spread),
      ]),
    ),
    '',
  ];
}
/**
 * The figures of the record page as Markdown. `bare` are the games that have
 * no log.
 */
export function summaryOf(
  f: Figures,
  filters: Filters,
  now: Date,
  bare: readonly number[] = [],
): string {
  const decided = f.good + f.evil + f.jester;
  const only = filterWords(filters);
  // A line for a style or a table size counts games, and not the seats in it.
  const perGame = (title: string, list: readonly Line[]) => [
    `## ${title}`,
    '',
    ...heading([title, 'Games', 'Good wins', 'Scored', ...SCORES]),
    ...list.map((l) =>
      row([
        capital(l.key),
        l.games,
        rate(l.wins, l.games, l.games),
        l.scored,
        ...scores(l),
      ]),
    ),
    '',
  ];
  return [
    '# AI games of Fearville',
    '',
    `Made ${now.toISOString().slice(0, 16).replace('T', ' ')} UTC.`,
    ...(only ? ['', `Which games: ${only}.`] : []),
    '',
    row(['Figure', 'Value']),
    '|---|---|',
    row(['Games', f.games]),
    row(['Games with a winner', decided]),
    row(['Good wins', rate(f.good, decided, decided)]),
    row(['Evil wins', rate(f.evil, decided, decided)]),
    row(['Jester wins', rate(f.jester, decided, decided)]),
    row(['Days, on average', one(f.days)]),
    row(['Games with a score', f.scored]),
    row(['Enjoyment (estimate), on average', one(f.enjoyment)]),
    ...PART_IDS.map((p) => row([`${PARTS[p].name}, on average`, one(f[p])])),
    ...(f.old ? [row(['Games scored the old way', f.old])] : []),
    row(['Rule checks tried', f.checks.tried]),
    row(['Rule checks failed', f.checks.failed]),
    '',
    'Win rates, days and enjoyment are of the games with a winner. Stopped and stuck games count as games and nothing more. Every player was a computer player, so enjoyment is an estimate.',
    ...(f.old
      ? [
          '',
          'A game that lost its log before the score got its seven parts keeps the score of the old way. It is in no average of enjoyment here.',
        ]
      : []),
    '',
    ...lines('Role', 'Wins', f.roles, roleName),
    ...lines('Curse', 'Wins', f.curses, curseName),
    ...lines('Archetype', 'Wins', f.archetypes),
    ...lines('Skill', 'Wins', f.skills),
    ...perGame('Storyteller style', f.styles),
    ...perGame('Number of players', f.players),
    ...marks(f),
    '`games.csv` has one row for each game and `seats.csv` one for each player of each game. `games/` holds the full log of every game that has one, for reading (.md) and for programs (.json).',
    ...(bare.length
      ? [
          '',
          `Without a log, and with every number: ${plural(bare.length, 'game')} (${inWords(bare, 200)}).`,
        ]
      : []),
    '',
  ].join('\n');
}

// ------------------------------------------------------------------ zips

type File = { name: string; packed: Packed };
const file = async (name: string, text: string): Promise<File> => ({
  name,
  packed: await pack(text),
});
async function* questions(asked: boolean): AsyncGenerator<File> {
  if (asked) yield await file('questions.md', questionFile());
}
async function* logFiles(
  db: D1Database,
  games: readonly number[],
  folder = '',
): AsyncGenerator<File> {
  // Few enough at a time to hold in memory, however long the games were.
  for (let i = 0; i < games.length; i += 10) {
    const files = await filesOf(db, games.slice(i, i + 10));
    // A game deleted since the download began is left out.
    for (const [name, packed] of files)
      yield { name: `${folder}game-${name}`, packed };
  }
}
async function* everything(
  db: D1Database,
  filters: Filters,
  now: Date,
  asked: boolean,
  by?: number,
): AsyncGenerator<File> {
  const { figures, games, versions } = await snapshot(db, filters, by);
  const shown = { ...filters, bots: filters.bots ?? versions[0]?.bots };
  yield* questions(asked);
  const bare = games.filter((g) => logState(g) === 'none').map((g) => g.id);
  yield await file('summary.md', summaryOf(figures, shown, now, bare));
  yield await file('games.csv', gamesCsv(games));
  const seats: SeatRow[] = [];
  const known = new Set(games.map((g) => g.id));
  for (let i = 0; i < games.length; i += 500) {
    const some = games.slice(i, i + 500);
    for (const s of await seatRows(db, some[0].id, some.at(-1)!.id))
      if (known.has(s.game)) seats.push(s);
  }
  yield await file('seats.csv', seatsCsv(seats));
  yield* logFiles(
    db,
    games.map((g) => g.id),
    'games/',
  );
}
/** Sends the parts as they are asked for, and makes no more than that. */
function streamOf(parts: AsyncGenerator<Uint8Array>) {
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await parts.next();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    async cancel() {
      await parts.return(undefined);
    },
  });
}
async function* oneGame(db: D1Database, game: GameRow, asked: boolean) {
  yield* questions(asked);
  if (logState(game) !== 'none') return yield* logFiles(db, [game.id]);
  // Without a log its numbers are what there is.
  yield await file('games.csv', gamesCsv([game]));
  yield await file('seats.csv', seatsCsv(await seatRows(db, game.id, game.id)));
}
/** `asked` puts the questions for a reader in with the logs. */
export const gameZip = (
  db: D1Database,
  game: GameRow,
  now: Date,
  asked = false,
) => streamOf(zipped(oneGame(db, game, asked), now));
export const recordZip = (
  db: D1Database,
  filters: Filters,
  now: Date,
  asked = false,
  by?: number,
) => streamOf(zipped(everything(db, filters, now, asked, by), now));
