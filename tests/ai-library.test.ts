// The record of AI games: its figures counted again by hand from the stored
// games, its list, deleting a game, and the downloads as a spreadsheet or an
// unzip program finds them.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  gamesCsv,
  gameZip,
  recordZip,
  summaryOf,
} from '../lib/ai-games/download.ts';
import { FORMULA, PART_IDS } from '../lib/ai-games/enjoyment.ts';
import {
  filterWords,
  isNarrowed,
  readFilters,
  writeFilters,
  type Filters,
} from '../lib/ai-games/filters.ts';
import {
  deleteStatements,
  gameRow,
  library,
  PAGE,
  snapshot,
  type Averages,
  type Figures,
  type GameRow,
  type Line,
  type SeatRow,
} from '../lib/ai-games/library.ts';
import { countOf, inWords, LOG_STATES } from '../lib/ai-games/kept.ts';
import { countLeft, matching, nextStep, STEP } from '../lib/ai-games/many.ts';
import { openGame, saveRun } from '../lib/ai-games/record.ts';
import { all, PLAYS, stored, unzipped, type Store } from './ai-kept.ts';
import { migratedD1 } from './sqlite-d1.ts';

const kept = stored();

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
        scored: new Set(
          xs.map(game).filter((id) => of.get(id)!.formula === FORMULA),
        ).size,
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
    scored: won.filter((g) => g.formula === FORMULA).length,
    old: won.filter((g) => g.formula !== FORMULA).length,
    checks: {
      tried: games.reduce((n, g) => n + g.checks_tried!, 0),
      failed: games.reduce((n, g) => n + g.checks_failed!, 0),
    },
    marks: [],
    styles: perGame((g) => g.style),
    players: perGame((g) => String(g.players)),
    roles: perSeat((s) => s.role),
    curses: perSeat((s) => s.curse),
    archetypes: perSeat((s) => s.archetype),
    skills: perSeat((s) => s.skill),
  };
}
/** One of each filter. */
const EACH: Filters = {
  set: 'run',
  script: 'horrors',
  players: 5,
  winner: 'good',
  style: 'balanced',
  archetype: 'Sleuth',
  skill: 'Expert',
  role: 'doctor',
  from: 3,
  until: 7,
  bots: 1,
};
/** None, each alone, and each with every two others next to it. */
const FILTERS: Filters[] = [
  {},
  { bots: 'all' },
  { winner: 'jester', bots: 'all' },
  { players: 10, role: 'mayor' },
  { set: 'another', bots: 'all' },
  ...Object.entries(EACH).flatMap(([key, value], i, list) => {
    const one = Object.fromEntries([[key, value]]) as Filters;
    const two = Object.fromEntries([
      list[(i + 1) % list.length],
      list[(i + 2) % list.length],
    ]) as Filters;
    return [one, { ...one, bots: one.bots ?? 'all' }, { ...one, ...two }];
  }),
];
/** Whether a game is one of them, looked at by itself. */
function passes(g: GameRow, seats: SeatRow[], f: Filters, newest: number) {
  const mine = seats.filter((s) => s.game === g.id);
  return (
    (f.bots === 'all' || g.bots === (f.bots ?? newest)) &&
    (!f.set || g.run === f.set) &&
    (!f.script || g.script === f.script) &&
    (!f.players || g.players === f.players) &&
    (!f.winner || g.winner === f.winner) &&
    (!f.style || g.style === f.style) &&
    (!f.archetype || mine.some((s) => s.archetype === f.archetype)) &&
    (!f.skill || mine.some((s) => s.skill === f.skill)) &&
    (!f.role || mine.some((s) => s.role === f.role)) &&
    (!f.from || g.ended! >= f.from) &&
    (!f.until || g.ended! < f.until)
  );
}
/** The games, some of older bots, each finished a moment after the last. */
const mixed = stored().then((store) => {
  store.sqlite.exec(
    'UPDATE ai_games SET ended=id,bots=CASE WHEN id%3=0 THEN 1 ELSE 2 END',
  );
  return store;
});

void test('every figure is a count of the stored games, whatever the filter', async () => {
  const store = await mixed;
  const games = all<GameRow>(store, 'ai_games');
  const seats = all<SeatRow>(store, 'ai_game_seats');
  assert.deepEqual(
    new Set(games.map((g) => g.state)),
    new Set(['won', 'stopped', 'stuck']),
  );
  const found = new Set<number>();
  for (const filter of FILTERS) {
    const mine = games.filter((g) => passes(g, seats, filter, 2));
    found.add(mine.length);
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
  // Between them they leave nothing, everything and much in between.
  assert.ok(found.has(0) && found.has(8) && found.size > 4, [...found].join());
  // A stopped game is a game, and has no part in any win rate.
  const { figures } = await library(store.db, { bots: 'all' });
  assert.equal(figures.games, 8);
  assert.equal(figures.good + figures.evil + figures.jester, 6);
  assert.equal(
    figures.styles.reduce((n, l) => n + l.games, 0),
    6,
  );
});

void test('the page opens on the newest bots that have games, and shows no game of older ones', async () => {
  const store = await mixed;
  const page = await library(store.db, {});
  assert.deepEqual(
    page.versions.map((v) => ({ ...v })),
    [
      { bots: 2, games: 6 },
      { bots: 1, games: 2 },
    ],
  );
  assert.ok(page.games.every((g) => g.bots === 2));
  assert.equal(page.figures.games, 6);
  assert.equal((await library(store.db, { bots: 'all' })).figures.games, 8);
  assert.equal((await library(store.db, { bots: 1 })).figures.games, 2);
  const text = (await unzipped(recordZip(store.db, {}, new Date()))).get(
    'summary.md',
  )!;
  assert.match(text, /^Which games: bots version 2\.$/m);
});

void test('filters go into an address and come back, and what it does not know is left out', () => {
  const round = (f: Filters) =>
    readFilters(new URLSearchParams(writeFilters(f)));
  const each = { ...EACH, set: crypto.randomUUID() };
  assert.deepEqual(round(each), each);
  assert.deepEqual(round({ bots: 'all' }), { bots: 'all' });
  assert.deepEqual(round({}), {});
  assert.deepEqual(
    readFilters(
      new URLSearchParams(
        'set=run&script=lanterns&players=4&winner=nobody&style=x&archetype=sleuth&skill=&role=constructor&from=soon&until=-1&bots=1e3&other=1',
      ),
    ),
    {},
  );
  assert.equal(
    filterWords({ script: 'horrorsPlus', players: 9, role: 'mayor' }),
    'version Plus, 9 players, Mayor in play',
  );
  // The bots the page opens on narrow nothing. Any others do.
  assert.ok(!isNarrowed({}, 2) && !isNarrowed({ bots: 2 }, 2));
  assert.ok(isNarrowed({ bots: 'all' }, 2) && isNarrowed({ bots: 1 }, 2));
  assert.ok(isNarrowed({ players: 5 }, 2));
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

const HAND = { admin: 'admin', now: 7 };
/** Does it to the end, or until `steps` steps are taken. */
async function many(
  store: Store,
  what: Parameters<typeof nextStep>[1],
  games: number[],
  steps = Infinity,
) {
  for (let i = 0; i < steps; i++) {
    const statements = await nextStep(store.db, what, games, HAND);
    if (!statements.length) return i;
    await store.db.batch(statements);
  }
  return steps;
}
void test('many games are deleted step by step: all that were picked, and none that finished since', async () => {
  const store = await stored();
  multiply(store, 460, true);
  store.sqlite
    .exec(`UPDATE ai_games SET style=CASE WHEN id%2=0 THEN 'balanced' ELSE 'stingy' END;
    INSERT INTO ai_game_marks(game,questions,model,readings,checked,loaded,spread,${PART_IDS.join(',')})
    SELECT id,1,'m','{}',1,1,0,${PART_IDS.map(() => 1).join(',')} FROM ai_games`);
  const filters: Filters = { style: 'balanced' };
  const before = await library(store.db, filters);
  const picked = await matching(store.db, filters);
  assert.ok(before.more && before.games.length === PAGE);
  const games = LOG_STATES.flatMap((s) => picked[s]);
  assert.equal(games.length, before.figures.games);
  assert.ok(games.length >= 230);
  // One more finishes while the admin is asked.
  const [last] = all<GameRow>(store, 'ai_games').slice(-1);
  store.sqlite.exec(
    `CREATE TEMP TABLE one AS SELECT * FROM ai_games WHERE id=${last.id};
     UPDATE one SET id=id+1,place=place+1,style='balanced'; INSERT INTO ai_games SELECT * FROM one`,
  );
  // It is cut off after one step, and tried again.
  assert.equal(await many(store, 'delete', games, 1), 1);
  assert.equal(await countLeft(store.db, 'delete', games), games.length - STEP);
  await many(store, 'delete', games);
  assert.equal(await countLeft(store.db, 'delete', games), 0);
  assert.equal(await many(store, 'delete', games), 0);

  const after = await library(store.db, filters);
  assert.deepEqual(
    after.games.map((g) => g.id),
    [last.id + 1],
  );
  const gone = new Set(games);
  const rest = all<GameRow>(store, 'ai_games');
  assert.ok(rest.every((g) => !gone.has(g.id)));
  assert.deepEqual((await library(store.db, {})).figures.games, rest.length);
  for (const name of ['ai_game_seats', 'ai_game_logs', 'ai_game_marks'])
    assert.ok(
      all<{ game: number }>(store, name).every((r) => !gone.has(r.game)),
      name,
    );
  const files = await unzipped(recordZip(store.db, {}, new Date()));
  assert.equal(table(files.get('games.csv')!).length, rest.length);
});

void test('removing the logs of 100 games changes no figure, and what is not scored yet keeps its log', async () => {
  const store = await stored();
  multiply(store, 100, true);
  // One waits for the parts of its score. One finishes after the download.
  store.sqlite.exec('UPDATE ai_games SET formula=NULL WHERE id=9');
  const by = 1_900_000_000_000;
  store.sqlite.exec(`UPDATE ai_games SET ended=${by + 1} WHERE id=104`);
  const { db } = store;
  const waits = (await gameRow(db, 9))!;
  assert.equal(waits.state, 'won');
  const before = await library(db, {});
  const taken = await unzipped(recordZip(db, {}, new Date(0), false, by));
  assert.equal(table(taken.get('games.csv')!).length, 103);
  assert.match(taken.get('summary.md')!, /^\| Games \| 103 \|$/m);
  const all103 = await matching(db, {});
  assert.deepEqual(all103.held, [9]);
  assert.deepEqual(all103.none, []);
  assert.equal(all103.kept.length, 103);
  const picked = all103.kept.filter((id) => id !== 104);

  await many(store, 'logs', [...picked, 9]);
  const left = all<{ game: number }>(store, 'ai_game_logs').map((r) => r.game);
  assert.deepEqual([...new Set(left)], [9, 104]);
  const after = await library(db, {});
  assert.deepEqual(after.figures, before.figures);
  assert.deepEqual(after.versions, before.versions);
  const bare = (g: GameRow) => ({ ...g, log_gone: null, log_by: null });
  assert.deepEqual(after.games.map(bare), before.games.map(bare));
  const [first] = (await library(db, {}, 2)).games;
  assert.deepEqual([first.log_gone, first.log_by], [HAND.now, HAND.admin]);
  // Trying again finds nothing to do, and does not sign it a second time.
  assert.equal(await many(store, 'logs', picked, Infinity), 0);
  assert.deepEqual((await matching(db, {})).none.length, 102);

  // A download still has every number, and says which logs are not in it.
  const files = await unzipped(recordZip(db, {}, new Date(0), false, by));
  const games = table(files.get('games.csv')!);
  assert.deepEqual(
    games.map(({ Log: _, ...rest }) => rest),
    table(taken.get('games.csv')!).map(({ Log: _, ...rest }) => rest),
  );
  assert.equal(games.filter((g) => g.Log.startsWith('removed ')).length, 102);
  assert.equal(files.get('seats.csv'), taken.get('seats.csv'));
  assert.deepEqual(
    [...files.keys()].filter((name) => name.startsWith('games/')).toSorted(),
    ['games/game-9.json', 'games/game-9.md'],
  );
  assert.match(
    files.get('summary.md')!,
    /^Without a log, and with every number: 102 games \(1 to 8 and 10 to 103\)\.$/m,
  );
  const one = await unzipped(gameZip(db, (await gameRow(db, 1))!, new Date(0)));
  assert.deepEqual([...one.keys()], ['games.csv', 'seats.csv']);
  assert.equal(table(one.get('games.csv')!)[0].Game, '1');
});

void test('the numbers of many games are written in few words', () => {
  assert.equal(inWords([]), '');
  assert.equal(inWords([5]), '5');
  assert.equal(inWords([6, 5]), '5, 6');
  assert.equal(inWords([9, 1, 2, 3, 7]), '1 to 3, 7 and 9');
  assert.equal(inWords([1, 3, 5, 7, 8], 2), '1, 3 and 3 more');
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
  assert.deepEqual(await nextStep(db, 'delete', [id], HAND), []);
  assert.deepEqual(await nextStep(db, 'logs', [id], HAND), []);
  assert.equal(countOf(await matching(db, {})), 0);
  assert.ok(await gameRow(db, id));
  // Nor is it in the record before it is over.
  assert.equal((await library(db, {})).figures.games, 0);
});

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
  const files = await unzipped(
    gameZip(db, (await gameRow(db, 2))!, new Date()),
  );
  assert.deepEqual([...files.keys()].toSorted(), ['game-2.json', 'game-2.md']);
  assert.match(files.get('game-2.md')!, /^# AI game 2: /);
  assert.equal(
    (JSON.parse(files.get('game-2.json')!) as { game: { id: number } }).game.id,
    2,
  );
});

void test('the rows of both tables add up to the figures on the page, under every filter', async () => {
  const { db } = await mixed;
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

void test('with 5,000 games every query of a filtered page goes by an index, and none reads a log', async () => {
  const store = await stored();
  multiply(store, 5000, false);
  const queries: string[] = [];
  const db = new Proxy(store.db, {
    get: (of, key) =>
      key === 'prepare'
        ? (query: string) => {
            queries.push(query);
            return of.prepare(query);
          }
        : (Reflect.get(of, key) as () => unknown).bind(of),
  });
  const started = performance.now();
  const page = await library(db, {
    script: 'horrors',
    role: 'doctor',
    from: 3,
  });
  const took = performance.now() - started;
  assert.ok(page.figures.games > 0 && page.figures.games < 5000);
  assert.ok(took < 2000, `${took} ms`);
  await library(db, {});
  await library(db, EACH);
  assert.ok(queries.length >= 30);
  for (const query of queries) {
    assert.doesNotMatch(query, /ai_game_logs/);
    const plan = (
      store.sqlite.prepare('EXPLAIN QUERY PLAN ' + query).all() as {
        detail: string;
      }[]
    ).map((r) => r.detail);
    const full = plan.filter((d) => d.startsWith('SCAN') && !/USING/.test(d));
    assert.deepEqual(full, [], `${query}\n${plan.join('\n')}`);
  }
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
