// Saved AI games scored again: from their logs when they come from before the
// seven parts, and from their saved parts ever after.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gamesCsv, recordZip } from '../lib/ai-games/download.ts';
import { FORMULA, PART_IDS } from '../lib/ai-games/enjoyment.ts';
import {
  filesOf,
  gameRow,
  library,
  seatRows,
} from '../lib/ai-games/library.ts';
import { logOf, type GameLog } from '../lib/ai-games/log.ts';
import {
  fileParts,
  openGame,
  openRun,
  saveGame,
} from '../lib/ai-games/record.ts';
import { rescore } from '../lib/ai-games/rescore.ts';
import { unpack } from '../lib/ai-games/zip.ts';
import { aiSettings, play } from './ai-table.ts';
import { migratedD1 } from './sqlite-d1.ts';

type Store = ReturnType<typeof migratedD1>;
/** Plays games for real and keeps them, as `keeper.ts` does. */
async function stored(games: number): Promise<Store> {
  const store = migratedD1();
  const { db } = store;
  const { seed: _, ...settings } = aiSettings('horrors', 6, '');
  await openRun(db, 'run', { ...settings, games, speed: 8 }, 1).run();
  for (let place = 1; place <= games; place++) {
    const own = aiSettings('horrors', 6, `saved-${place}`);
    const { match, events } = play(own);
    const how = { app: 'a', policy: 'p', bots: 1 };
    const id = await openGame(
      db,
      {
        run: 'run',
        place,
        seed: own.seed,
        script: 'horrors',
        players: 6,
        style: 'balanced',
        speed: 8,
        ...how,
      },
      1,
    );
    const log = logOf(match, events, {
      id,
      place,
      of: games,
      speeds: [8],
      realMs: 1,
      ...how,
    });
    await saveGame(db, log, 2);
  }
  return store;
}
const logIn = async ({ db }: Store, id: number) =>
  JSON.parse(
    await unpack((await filesOf(db, [id], 'json')).get(`${id}.json`)!.data),
  ) as GameLog;
/** Everything kept of the games, with their logs read. */
async function kept(store: Store) {
  const rows = (table: string) =>
    store.sqlite
      .prepare(`SELECT * FROM ${table} ORDER BY rowid`)
      .all()
      .map((r) => ({ ...r }));
  return { games: rows('ai_games'), seats: rows('ai_game_seats') };
}
/** Makes a game what one saved before the seven parts is. */
async function age({ db, sqlite }: Store, id: number, score = 3.3) {
  const none = PART_IDS.map((p) => p + '=NULL').join(',');
  sqlite.exec(
    `UPDATE ai_games SET formula=NULL,bots=NULL,enjoyment=${score},${none} WHERE id=${id};
     UPDATE ai_game_seats SET enjoyment=${score},${none} WHERE game=${id}`,
  );
  const log = await logIn({ db, sqlite }, id);
  const old = {
    score,
    parts: { close: 1, doing: 2, alive: 3, informed: 4, turns: 5 },
  } as unknown as GameLog['result']['enjoyment'];
  delete log.game.bots;
  log.result.enjoyment = old;
  for (const s of log.result.seats) s.enjoyment = old;
  sqlite.exec(`DELETE FROM ai_game_logs WHERE game=${id}`);
  for (const part of await fileParts(log))
    await db
      .prepare('INSERT INTO ai_game_logs VALUES (?,?,?,?,?,?)')
      .bind(id, ...part)
      .run();
}
const dropLog = ({ sqlite }: Store, id: number) =>
  sqlite.exec(`DELETE FROM ai_game_logs WHERE game=${id}`);

void test('a saved game with a log gets the score and the parts it would have had, and only once', async () => {
  const store = await stored(3);
  const before = await kept(store);
  const logs = await Promise.all([1, 2].map((id) => logIn(store, id)));
  await age(store, 1);
  await age(store, 2);
  assert.equal(await rescore(store.db), 2);
  const after = await kept(store);
  // Which bots played it stays unknown, and reads as version 1.
  for (const g of before.games.slice(0, 2)) g.bots = null;
  assert.deepEqual(after, before);
  // Its log says the same as the table, in both files.
  for (const [i, id] of [1, 2].entries()) {
    const log = await logIn(store, id);
    assert.deepEqual(log.result, logs[i].result);
    assert.equal(log.result.enjoyment!.formula, FORMULA);
    const md = await unpack(
      (await filesOf(store.db, [id], 'md')).get(`${id}.md`)!.data,
    );
    assert.match(md, /Suspense/);
    assert.match(md, /bots 1/);
  }
  assert.equal(await rescore(store.db), 0);
  assert.deepEqual(await kept(store), after);
});

void test('a game without a log keeps its old score, is named as such and is in no average', async () => {
  const store = await stored(3);
  const { db } = store;
  await age(store, 2);
  dropLog(store, 2);
  assert.equal(await rescore(db), 0);
  const old = (await gameRow(db, 2))!;
  assert.equal(old.enjoyment, 3.3);
  assert.equal(old.formula, null);
  const { figures } = await library(db, {});
  const others = await Promise.all([1, 3].map((id) => gameRow(db, id)));
  assert.equal(figures.old, 1);
  assert.equal(
    figures.enjoyment,
    Math.round(
      others.reduce((n, g) => n + Math.round(g!.enjoyment! * 10), 0) / 2,
    ) / 10,
  );
  // It still counts as a game, everywhere.
  assert.equal(figures.games, 3);
  assert.equal(figures.players[0].games, 3);
  const csv = gamesCsv([old, others[0]!]).split('\r\n');
  const at = csv[0].split(',').indexOf('Scored');
  assert.equal(csv[1].split(',')[at], 'the old way');
  assert.equal(csv[2].split(',')[at], `formula ${FORMULA}`);
  const zip = Buffer.from(
    await new Response(recordZip(db, {}, new Date())).arrayBuffer(),
  );
  assert.ok(zip.length > 0);
});

void test('a new formula scores from the saved parts, the same with a log and without', async () => {
  const store = await stored(2);
  const { db, sqlite } = store;
  const right = await kept(store);
  // As if both had been scored with weights that are no longer in use.
  sqlite.exec(
    'UPDATE ai_games SET formula=-1,enjoyment=0; UPDATE ai_game_seats SET enjoyment=0',
  );
  dropLog(store, 2);
  // Were the log asked, it would say something else.
  const log = await logIn(store, 1);
  log.events = [];
  for (const [kind, part, ...packed] of await fileParts(log))
    await db
      .prepare(
        'INSERT OR REPLACE INTO ai_game_logs(game,kind,part,crc,size,data) VALUES (1,?,?,?,?,?)',
      )
      .bind(kind, part, ...packed)
      .run();
  assert.equal(await rescore(db), 2);
  assert.deepEqual(await kept(store), right);
  assert.equal(
    (await logIn(store, 1)).result.enjoyment!.score,
    right.games[0].enjoyment,
  );
  // One whose log is gone does not get one.
  assert.equal((await filesOf(db, [2])).size, 0);
});

void test('a log that cannot be read is passed over, and a round ends in time', async () => {
  const store = await stored(3);
  const { db, sqlite } = store;
  for (const id of [1, 2, 3]) await age(store, id);
  sqlite.exec(
    "UPDATE ai_game_logs SET data='AAAA' WHERE game=2 AND kind='json'",
  );
  const { error } = console;
  const said: unknown[] = [];
  console.error = (entry) => said.push(entry);
  try {
    // The clock says the round is over once the newest game is done.
    let looks = 0;
    assert.equal(await rescore(db, () => (looks++ < 2 ? 0 : 1e9)), 1);
    assert.equal((await gameRow(db, 3))!.formula, FORMULA);
    assert.equal((await gameRow(db, 1))!.formula, null);
    assert.equal(await rescore(db), 1);
  } finally {
    console.error = error;
  }
  assert.equal(said.length, 1);
  assert.match(JSON.stringify(said[0]), /AI game 2/);
  assert.equal((await gameRow(db, 1))!.formula, FORMULA);
  assert.equal((await gameRow(db, 2))!.enjoyment, 3.3);
  assert.equal((await seatRows(db, 1, 1)).length, 6);
});
