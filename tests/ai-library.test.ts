// The record of AI games: its figures counted again by hand from the stored
// games, its list, deleting a game, and the downloads as a spreadsheet or an
// unzip program finds them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32, inflateRawSync } from 'node:zlib';
import {
  gamesCsv,
  gameZip,
  recordZip,
  summaryOf,
} from '../lib/ai-games/download.ts';
import { FORMULA, PART_IDS } from '../lib/ai-games/enjoyment.ts';
import {
  deleteStatements,
  gameRow,
  library,
  PAGE,
  snapshot,
  type Averages,
  type Figures,
  type Filters,
  type GameRow,
  type Line,
  type SeatRow,
} from '../lib/ai-games/library.ts';
import { logOf } from '../lib/ai-games/log.ts';
import { startMatch, step } from '../lib/ai-games/match.ts';
import {
  openGame,
  openRun,
  saveGame,
  saveRun,
} from '../lib/ai-games/record.ts';
import type { MatchEvent } from '../lib/ai-games/events.ts';
import { styleOf } from '../lib/game/storyteller/styles.ts';
import { aiSettings, type Asked } from './ai-table.ts';
import { migratedD1 } from './sqlite-d1.ts';

type Store = ReturnType<typeof migratedD1>;
type Play = {
  script: 'horrors' | 'horrorsPlus';
  players: number;
  asked?: Asked;
  /** Moments to play before an admin stops it, or it gets stuck. */
  steps?: number;
  stuck?: boolean;
};
const PLAYS: Play[] = [
  { script: 'horrors', players: 5 },
  { script: 'horrors', players: 6, asked: { storyteller: styleOf('stingy') } },
  { script: 'horrors', players: 7, asked: { storyteller: styleOf('neutral') } },
  { script: 'horrorsPlus', players: 8 },
  {
    script: 'horrorsPlus',
    players: 9,
    asked: { storyteller: styleOf('dramatic') },
  },
  { script: 'horrors', players: 5, asked: { cpu: { skill: 'Expert' } } },
  { script: 'horrors', players: 8, steps: 60 },
  { script: 'horrors', players: 6, steps: 50, stuck: true },
];
/** Plays them for real, in one run, and keeps them. */
async function stored(plays: readonly Play[] = PLAYS): Promise<Store> {
  const store = migratedD1();
  const { db } = store;
  const { seed: _, ...settings } = aiSettings('horrors', 5, '');
  await openRun(db, 'run', { ...settings, games: 100, speed: 8 }, 1).run();
  for (const [i, p] of plays.entries()) {
    const own = aiSettings(p.script, p.players, `kept-${i}`, p.asked);
    const match = startMatch(own);
    const events: MatchEvent[] = [];
    while (!match.ending && match.steps < (p.steps ?? Infinity))
      events.push(...step(match));
    if (p.stuck)
      match.ending = {
        kind: 'stuck',
        reason: 'Nothing happened',
        last: 'dusk',
      };
    const id = await openGame(
      db,
      {
        run: 'run',
        place: i + 1,
        seed: own.seed,
        script: p.script,
        players: p.players,
        style: own.storyteller.style,
        speed: 8,
        app: 'app',
        policy: 'policy',
        bots: 1,
      },
      1_800_000_000_000,
    );
    const log = logOf(match, events, {
      id,
      place: i + 1,
      of: 100,
      speeds: [8],
      realMs: 90_000,
      app: 'app',
      policy: 'policy',
      bots: 1,
      stopped: !match.ending,
    });
    await saveGame(db, log, 1_800_000_100_000);
  }
  return store;
}
const kept = stored();

const all = <T>({ sqlite }: Store, table: string) =>
  sqlite.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all() as T[];

/** To one decimal, from sums of whole tenths so that a half rounds up. */
const mean = (list: number[]) =>
  list.length
    ? Math.round(
        list.reduce((a, b) => a + Math.round(b * 10), 0) / list.length,
      ) / 10
    : null;
/** The same figures, counted one game at a time. */
function counted(games: GameRow[], seats: SeatRow[]): Figures {
  const won = games.filter((g) => g.winner);
  const of = new Map(won.map((g) => [g.id, g]));
  // A score of the old way is another thing, so no average has it.
  const averages = (rows: (GameRow | SeatRow)[]): Averages => {
    const fresh = rows.filter(
      (r) => of.get('game' in r ? r.game : r.id)?.formula === FORMULA,
    );
    return Object.fromEntries(
      (['enjoyment', ...PART_IDS] as const).map((c) => [
        c,
        mean(fresh.map((r) => r[c]!)),
      ]),
    ) as Averages;
  };
  const mine = seats.filter((s) => of.has(s.game));
  const lines = <T extends GameRow | SeatRow>(
    list: T[],
    key: (x: T) => string,
    game: (x: T) => number,
    wins: (x: T) => boolean,
  ): Line[] =>
    [...Map.groupBy(list.filter(key), key)]
      .map(([k, xs]) => ({
        key: k,
        games: new Set(xs.map(game)).size,
        seats: xs.length,
        wins: xs.filter(wins).length,
        ...averages(xs),
      }))
      .toSorted((a, b) =>
        Number.isNaN(Number(a.key))
          ? a.key < b.key
            ? -1
            : 1
          : Number(a.key) - Number(b.key),
      );
  const perGame = (key: (g: GameRow) => string) =>
    lines(
      won,
      key,
      (g) => g.id,
      (g) => g.winner === 'good',
    );
  const perSeat = (key: (s: SeatRow) => string) =>
    lines(
      mine,
      key,
      (s) => s.game,
      (s) => !!s.won,
    );
  return {
    games: games.length,
    good: won.filter((g) => g.winner === 'good').length,
    evil: won.filter((g) => g.winner === 'evil').length,
    jester: won.filter((g) => g.winner === 'jester').length,
    days: mean(won.map((g) => g.day!)),
    ...averages(won),
    old: won.filter((g) => g.formula !== FORMULA).length,
    checks: {
      tried: games.reduce((n, g) => n + g.checks_tried!, 0),
      failed: games.reduce((n, g) => n + g.checks_failed!, 0),
    },
    styles: perGame((g) => g.style),
    players: perGame((g) => String(g.players)),
    roles: perSeat((s) => s.role),
    curses: perSeat((s) => s.curse),
    archetypes: perSeat((s) => s.archetype),
    skills: perSeat((s) => s.skill),
  };
}
const FILTERS: Filters[] = [
  {},
  { script: 'horrors' },
  { script: 'horrorsPlus' },
  { winner: 'good' },
  { winner: 'evil', script: 'horrors' },
  { winner: 'jester' },
];
const passes = (g: GameRow, f: Filters) =>
  (!f.script || g.script === f.script) && (!f.winner || g.winner === f.winner);

void test('every figure is a count of the stored games, whatever the filter', async () => {
  const store = await kept;
  const games = all<GameRow>(store, 'ai_games');
  const seats = all<SeatRow>(store, 'ai_game_seats');
  assert.deepEqual(
    new Set(games.map((g) => g.state)),
    new Set(['won', 'stopped', 'stuck']),
  );
  for (const filter of FILTERS) {
    const mine = games.filter((g) => passes(g, filter));
    const page = await library(store.db, filter);
    assert.deepEqual(
      page.figures,
      counted(mine, seats),
      JSON.stringify(filter),
    );
    assert.deepEqual(
      page.games.map((g) => g.id),
      mine.map((g) => g.id).toReversed(),
    );
  }
  // A stopped game is a game, and has no part in any win rate.
  const { figures } = await library(store.db, {});
  assert.equal(figures.games, 8);
  assert.equal(figures.good + figures.evil + figures.jester, 6);
  assert.equal(
    figures.styles.reduce((n, l) => n + l.games, 0),
    6,
  );
});

void test('with no games there is nothing to count and nothing breaks', async () => {
  const { db } = migratedD1();
  const { figures, games, more } = await library(db, {});
  assert.deepEqual(games, []);
  assert.equal(more, false);
  assert.equal(figures.games, 0);
  assert.equal(figures.days, null);
  assert.match(summaryOf(figures, {}, new Date(0)), /\| Good wins \| – \|/);
});

void test('a deleted game is gone from the list, the figures, the storage and the next download', async () => {
  const store = await stored(PLAYS.slice(0, 3));
  const { db } = store;
  const [first] = all<GameRow>(store, 'ai_games');
  const rows = (table: string, id: number) =>
    all<{ game: number }>(store, table).filter((r) => r.game === id).length;
  assert.equal(rows('ai_game_logs', first.id), 2);
  await db.batch(deleteStatements(db, first));
  assert.equal(await gameRow(db, first.id), null);
  assert.equal(rows('ai_game_logs', first.id), 0);
  assert.equal(rows('ai_game_seats', first.id), 0);
  const page = await library(db, {});
  assert.deepEqual(
    page.figures,
    counted(
      all<GameRow>(store, 'ai_games'),
      all<SeatRow>(store, 'ai_game_seats'),
    ),
  );
  assert.equal(page.figures.games, 2);
  const files = await unzipped(recordZip(db, {}, new Date()));
  assert.ok(
    ![...files.keys()].some((name) => name.includes(`game-${first.id}.`)),
  );
  // Its run is kept while it has games or is still going, and no longer.
  assert.equal(all(store, 'ai_runs').length, 1);
  for (const g of page.games) await db.batch(deleteStatements(db, g));
  assert.equal(all(store, 'ai_runs').length, 1);
  await saveRun(db, 'run', { state: 'done', speed: 8, place: 3 }).run();
  await db.batch(deleteStatements(db, first));
  assert.equal(all(store, 'ai_runs').length, 0);
});

void test('a game that is being played cannot be deleted', async () => {
  const { db } = await stored([]);
  const head = {
    run: 'run',
    place: 1,
    seed: 's',
    script: 'horrors',
    players: 5,
    style: 'balanced',
    speed: 1,
    app: 'a',
    policy: 'p',
    bots: 1,
  };
  const id = await openGame(db, head, 1);
  const game = (await gameRow(db, id))!;
  await db.batch(deleteStatements(db, game));
  assert.ok(await gameRow(db, id));
  // Nor is it in the record before it is over.
  assert.equal((await library(db, {})).figures.games, 0);
});

/** The files of a zip, read from its list as an unzip program does. */
async function unzipped(
  stream: ReadableStream<Uint8Array>,
): Promise<Map<string, string>> {
  const zip = Buffer.from(await new Response(stream).arrayBuffer());
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  const files = new Map<string, string>();
  let at = zip.readUInt32LE(end + 16);
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    assert.equal(zip.readUInt32LE(at), 0x02014b50);
    const [crc, packed, size] = [16, 20, 24].map((o) =>
      zip.readUInt32LE(at + o),
    );
    const length = zip.readUInt16LE(at + 28);
    const name = zip.toString('utf8', at + 46, at + 46 + length);
    const local = zip.readUInt32LE(at + 42);
    assert.equal(zip.readUInt32LE(local), 0x04034b50);
    const from = local + 30 + zip.readUInt16LE(local + 26);
    const data = inflateRawSync(zip.subarray(from, from + packed));
    assert.equal(data.length, size);
    assert.equal(crc32(data), crc);
    files.set(name, data.toString('utf8'));
    at += 46 + length;
  }
  assert.equal(at, end);
  return files;
}
/** Rows of a CSV file by column name, as a spreadsheet reads them. */
function table(text: string): Record<string, string>[] {
  assert.equal(text.charCodeAt(0), 0xfeff);
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 1; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      rows.at(-1)!.push(cell);
      cell = '';
    } else if (c === '\r' && text[i + 1] === '\n') {
      rows.at(-1)!.push(cell);
      cell = '';
      rows.push([]);
      i++;
    } else cell += c;
  }
  assert.deepEqual(rows.pop(), []);
  const [head, ...body] = rows;
  return body.map((r) => {
    assert.equal(r.length, head.length);
    return Object.fromEntries(head.map((name, i) => [name, r[i]]));
  });
}

void test('one game downloads as its two files', async () => {
  const { db } = await kept;
  const files = await unzipped(gameZip(db, 2, new Date()));
  assert.deepEqual([...files.keys()].toSorted(), ['game-2.json', 'game-2.md']);
  assert.match(files.get('game-2.md')!, /^# AI game 2: /);
  assert.equal(
    (JSON.parse(files.get('game-2.json')!) as { game: { id: number } }).game.id,
    2,
  );
});

void test('the rows of both tables add up to the figures on the page, under every filter', async () => {
  const { db } = await kept;
  for (const filter of FILTERS) {
    const { figures } = await library(db, filter);
    const files = await unzipped(recordZip(db, filter, new Date()));
    const games = table(files.get('games.csv')!);
    const seats = table(files.get('seats.csv')!);
    assert.equal(games.length, figures.games);
    const won = games.filter((g) => g.Winner);
    assert.equal(won.filter((g) => g.Winner === 'Good').length, figures.good);
    assert.equal(won.filter((g) => g.Winner === 'Evil').length, figures.evil);
    assert.equal(mean(won.map((g) => Number(g.Days))), figures.days);
    for (const [name, value] of [
      ['Enjoyment', figures.enjoyment],
      ['Suspense', figures.suspense],
      ['Social spark', figures.social],
    ] as const)
      assert.equal(
        mean(won.map((g) => Number(g[`${name} (estimate)`]))),
        value,
      );
    assert.equal(
      games.reduce((n, g) => n + Number(g['Rule checks failed']), 0),
      figures.checks.failed,
    );
    const decided = new Set(won.map((g) => g.Game));
    const mine = seats.filter((s) => decided.has(s.Game));
    for (const l of figures.skills) {
      const rows = mine.filter((s) => s.Skill === l.key);
      assert.equal(rows.length, l.seats);
      assert.equal(rows.filter((s) => s.Won === 'yes').length, l.wins);
    }
    assert.equal(
      mine.length,
      figures.roles.reduce((n, l) => n + l.seats, 0),
    );
    // Every game in the table has its two files, and there are no others.
    assert.deepEqual(
      [...files.keys()].filter((f) => f.startsWith('games/')).toSorted(),
      games
        .flatMap((g) => [
          `games/game-${g.Game}.json`,
          `games/game-${g.Game}.md`,
        ])
        .toSorted(),
    );
    assert.match(files.get('summary.md')!, /^# AI games of Fearville/);
  }
});

void test('a comma, a quote, a line break and an accent survive the table', async () => {
  const [game] = all<GameRow>(await kept, 'ai_games');
  const reason = 'Señora “Ünal”, she said "no",\r\nand left';
  assert.equal(table(gamesCsv([{ ...game, reason }]))[0].Reason, reason);
});

void test('a win rate from fewer than 20 games says how many', async () => {
  const { figures } = await snapshot((await kept).db, {});
  const text = summaryOf(figures, {}, new Date());
  assert.match(text, /\| Good wins \| \d+% \(6 games\) \|/);
  const many = { ...figures, good: 12, evil: 8, jester: 0 };
  assert.match(summaryOf(many, {}, new Date()), /\| Good wins \| 60% \|/);
});

/** As many games as `n`, each the copy of one that was played. */
function multiply(store: Store, n: number, logs: boolean) {
  const { sqlite } = store;
  // Every column as it is, but for those that tell the copies apart.
  const columns = (table: string, own: Record<string, string>) =>
    (
      sqlite.prepare(`SELECT name FROM pragma_table_info(?)`).all(table) as {
        name: string;
      }[]
    )
      .map(({ name }) => own[name] ?? 't.' + name)
      .join(',');
  sqlite.exec(`WITH RECURSIVE k(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM k WHERE i<${Math.ceil(n / 8) - 1})
    INSERT INTO ai_games SELECT ${columns('ai_games', { id: 't.id+k.i*8', place: 't.place+k.i*8' })}
    FROM ai_games t CROSS JOIN k`);
  for (const table of ['ai_game_seats', ...(logs ? ['ai_game_logs'] : [])])
    sqlite.exec(`INSERT INTO ${table} SELECT ${columns(table, { game: 'g.id' })} FROM ai_games g
      JOIN ${table} t ON t.game=(g.id-1)%8+1 WHERE g.id>8`);
}

void test('the page of a record of 1,000 games is ready well inside two seconds, and turns page by page', async () => {
  const store = await stored();
  multiply(store, 1000, false);
  const started = performance.now();
  const page = await library(store.db, {});
  const took = performance.now() - started;
  assert.equal(page.figures.games, 1000);
  assert.ok(took < 500, `${took} ms`);
  const seen: number[] = [];
  let before: number | undefined;
  for (;;) {
    const next = await library(store.db, {}, before);
    assert.ok(next.games.length <= PAGE);
    seen.push(...next.games.map((g) => g.id));
    if (!next.more) break;
    before = next.games.at(-1)!.id;
  }
  assert.deepEqual(
    seen,
    Array.from({ length: 1000 }, (_, i) => 1000 - i),
  );
});

void test('a record of 500 games downloads in full', async () => {
  const store = await stored();
  multiply(store, 500, true);
  const files = await unzipped(recordZip(store.db, {}, new Date()));
  const games = table(files.get('games.csv')!);
  assert.equal(games.length, 504);
  assert.equal(files.size, 3 + games.length * 2);
  assert.equal(
    table(files.get('seats.csv')!).length,
    all(store, 'ai_game_seats').length,
  );
});
