// Runs of AI games with nobody watching: one game after another, at the speed
// asked for, through restarts and failures, and never near a real game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { BOTS_VERSION } from '../lib/game/cpu/version.ts';
import { runSettings, runner } from './ai-runner.ts';

type GameRow = {
  id: number;
  place: number;
  state: string;
  winner: string | null;
  seed: string;
  speed: number;
  app: string;
  bots: number;
  real_ms: number;
  table_ms: number;
  reason: string;
};
const GAMES = 'SELECT * FROM ai_games ORDER BY id';

void test('a run of ten games finishes by itself, and leaves every table of the real game as it was', async () => {
  const r = await runner(runSettings('horrors', 5, 10));
  // Something in the real tables, to see that it stays as it is.
  r.sqlite.exec(
    "INSERT INTO accounts(id,handle,name,email,created) VALUES ('a1','ann','Ann','ann@example.invalid',1)",
  );
  const real = r
    .rows<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'ai_%'",
    )
    .map((t) => t.name);
  assert.ok(real.length > 20);
  const kept = () =>
    Object.fromEntries(
      real.map((name) => [name, r.rows(`SELECT * FROM "${name}"`)]),
    );
  const before = kept();
  await r.run();
  const games = r.rows<GameRow>(GAMES);
  assert.equal(games.length, 10);
  assert.deepEqual(
    games.map((g) => g.place),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  );
  for (const g of games) assert.equal(g.state, 'won');
  // The figures of two kinds of bots are told apart by this.
  for (const g of games) assert.equal(g.bots, BOTS_VERSION);
  // A new seed each.
  assert.equal(new Set(games.map((g) => g.seed)).size, 10);
  assert.equal(
    r.rows<{ n: number }>('SELECT COUNT(*) AS n FROM ai_game_seats')[0].n,
    50,
  );
  assert.deepEqual(
    r
      .rows('SELECT state,place FROM ai_runs')
      .map((x) => ({ ...(x as object) })),
    [{ state: 'done', place: 10 }],
  );
  assert.deepEqual(kept(), before);
  // Nothing is left in the object, and it does not wake again.
  assert.equal(r.object.tables(), 0);
  assert.equal(r.object.alarm.at, null);
});

void test('the statements of a run name no table but their own', () => {
  // SQLite's own: its list of tables, and the items of a list in JSON.
  const known = ['sqlite_master', 'json_each'];
  const own = /\b(?:INTO|FROM|UPDATE|JOIN|REFERENCES)\s+([a-z_]+)/g;
  for (const file of readdirSync('lib/ai-games')) {
    const source = readFileSync(`lib/ai-games/${file}`, 'utf8');
    for (const [, name] of source.matchAll(own))
      assert.ok(
        name.startsWith('ai_') || known.includes(name),
        `${file} reaches for ${name}`,
      );
  }
});

void test('a game at 8x takes about an eighth of the time it takes at 1x', async () => {
  const id = crypto.randomUUID();
  const took: Record<number, GameRow> = {};
  for (const speed of [1, 2, 4, 8] as const) {
    const r = await runner(runSettings('horrors', 6, 1, speed), id);
    const from = r.clock.now;
    await r.run();
    [took[speed]] = r.rows<GameRow>(GAMES);
    // What it says it took is what went by.
    assert.ok(Math.abs(took[speed].real_ms - (r.clock.now - from)) < 3000);
  }
  // The same game each time, in table time and to the end.
  for (const speed of [2, 4, 8]) {
    assert.equal(took[speed].table_ms, took[1].table_ms);
    const share = took[1].real_ms / took[speed].real_ms;
    assert.ok(Math.abs(share / speed - 1) < 0.05, `${speed}x: ${share}`);
  }
  assert.ok(Math.abs(took[1].real_ms / took[1].table_ms - 1) < 0.01);
});

void test('the speed can change during a game, and the clock that runs goes on from where it is', async () => {
  // A named run, so that it is the same game every time.
  const r = await runner(
    runSettings('horrors', 5, 1, 1),
    '00000000-0000-4000-8000-000000000001',
  );
  await r.tick();
  await r.tick();
  const at = async () => (await r.keeper.view(0, 0))!.game!.at;
  const before = await at();
  r.clock.now += 1000;
  assert.equal(await at(), before + 1000);
  await r.keeper.order({ action: 'speed', speed: 8 });
  assert.equal(await at(), before + 1000);
  r.clock.now += 1000;
  assert.equal(await at(), before + 9000);
  // The alarm that was set for 1x is set anew.
  assert.ok(r.object.alarm.at! - r.clock.now < 10_000);
  await r.run();
  const [game] = r.rows<GameRow>(GAMES);
  assert.equal(game.speed, 8);
  assert.ok(
    game.real_ms * 6 < game.table_ms,
    `${game.real_ms} of ${game.table_ms}`,
  );
});

void test('a paused run stands still until it is resumed', async () => {
  const r = await runner(runSettings('horrors', 5, 1));
  await r.run(() => r.rows(GAMES).length === 0);
  for (let i = 0; i < 20; i++) await r.tick();
  await r.keeper.order({ action: 'pause' });
  assert.equal(r.object.alarm.at, null);
  const before = await r.keeper.view(0, 0);
  assert.equal(before!.state, 'paused');
  r.clock.now += 3_600_000;
  // Even an alarm that comes anyway plays nothing.
  await r.keeper.wake();
  assert.deepEqual(await r.keeper.view(0, 0), before);
  assert.deepEqual(
    r.rows<{ state: string }>('SELECT state FROM ai_runs')[0].state,
    'paused',
  );
  await r.keeper.order({ action: 'resume' });
  await r.run();
  const [game] = r.rows<GameRow>(GAMES);
  assert.equal(game.state, 'won');
  // The hour it stood still is no part of the game.
  assert.ok(game.real_ms < 1_000_000, String(game.real_ms));
});

void test('a run goes on after the server restarts, and comes out as if it never had', async () => {
  const id = crypto.randomUUID();
  const settings = runSettings('horrorsPlus', 9, 2);
  const logs = 'SELECT game,kind,crc,size FROM ai_game_logs ORDER BY game,kind';
  const whole = await runner(settings, id);
  await whole.run();
  const broken = await runner(settings, id);
  let n = 0;
  while (await broken.tick())
    if (++n % 7 === 0) {
      broken.restart();
      // It was away for a while: nobody at the table saw that time go by.
      broken.clock.now += 600_000;
    }
  assert.ok(n > 100);
  const plain = (rows: GameRow[]) =>
    rows.map(({ id: n, state, winner, seed, table_ms }) => ({
      n,
      state,
      winner,
      seed,
      table_ms,
    }));
  assert.deepEqual(
    plain(broken.rows<GameRow>(GAMES)),
    plain(whole.rows<GameRow>(GAMES)),
  );
  assert.deepEqual(
    broken.rows<{ kind: string }>(logs).map((x) => x.kind),
    ['json', 'md', 'json', 'md'],
  );
});

void test('a game played under two builds says so', async () => {
  const r = await runner(runSettings('horrors', 5, 1));
  for (let i = 0; i < 10; i++) await r.tick();
  r.restart('build-2');
  await r.run();
  assert.equal(r.rows<GameRow>(GAMES)[0].app, 'build-1, then build-2');
});

void test('stopping ends the game, keeps its log so far and cancels the rest', async () => {
  const r = await runner(runSettings('horrors', 6, 5));
  await r.run(() => r.rows(GAMES).length < 2);
  for (let i = 0; i < 15; i++) await r.tick();
  const { events } = (await r.keeper.view(0, 0))!.game!;
  assert.ok(events.length > 3);
  await r.keeper.order({ action: 'stop' });
  assert.equal(await r.keeper.view(0, 0), null);
  assert.equal(await r.tick(), false);
  const games = r.rows<GameRow>(GAMES);
  assert.deepEqual(
    games.map((g) => [g.place, g.state, g.winner !== null]),
    [
      [1, 'won', true],
      [2, 'stopped', false],
    ],
  );
  assert.equal(
    r.rows<{ n: number }>(
      `SELECT COUNT(*) AS n FROM ai_game_logs WHERE game=${games[1].id}`,
    )[0].n,
    2,
  );
  assert.equal(await r.keeper.order({ action: 'resume' }), false);
  assert.equal(
    r.rows<{ state: string }>('SELECT state FROM ai_runs')[0].state,
    'stopped',
  );
});

void test('a paused run can be stopped', async () => {
  const r = await runner(runSettings('horrors', 5, 3));
  for (let i = 0; i < 10; i++) await r.tick();
  await r.keeper.order({ action: 'pause' });
  await r.keeper.order({ action: 'stop' });
  assert.deepEqual(
    r.rows<GameRow>(GAMES).map((g) => g.state),
    ['stopped'],
  );
});

void test('the page gets each event once, and all of them for a game it has not seen', async () => {
  const r = await runner(runSettings('horrors', 5, 2));
  await r.run(() => r.rows(GAMES).length === 0);
  const seen: number[] = [];
  let game = 0;
  let last = 0;
  while (r.rows(GAMES).length === 1) {
    const v = (await r.keeper.view(game, last))!;
    if (v.game) {
      assert.equal(v.game.seats.length, 5);
      game = v.game.id;
      seen.push(...v.game.events.map((e) => e.n));
      last = v.game.events.at(-1)?.n ?? last;
    }
    if (!(await r.tick())) break;
  }
  assert.deepEqual(
    seen,
    seen.map((_, i) => i + 1),
  );
  assert.ok(seen.length > 20);
  // The next game starts from its own first event.
  await r.tick();
  const next = (await r.keeper.view(game, last))!.game!;
  assert.notEqual(next.id, game);
  assert.equal(next.events[0].n, 1);
});

void test('a database that is away delays a run and does not end it, and nothing of the log is written to the server’s own logs', async (t) => {
  const logged: unknown[] = [];
  t.mock.method(console, 'error', (...args: unknown[]) => logged.push(...args));
  const r = await runner(runSettings('horrors', 5, 2));
  await r.run(() => r.rows(GAMES).length === 0);
  const batch = r.db.batch.bind(r.db);
  let refused = 0;
  Object.assign(r.db, {
    batch: async (...args: Parameters<D1Database['batch']>) => {
      if (refused++ < 3) throw Error('D1_ERROR: storage is away');
      return batch(...args);
    },
  });
  await r.run();
  assert.deepEqual(
    r.rows<GameRow>(GAMES).map((g) => g.state),
    ['won', 'won'],
  );
  assert.equal(logged.length, 3);
  const text = JSON.stringify(logged);
  for (const secret of ['Mara', 'Horror', 'Wraith', 'Monster', 'visits'])
    assert.ok(!text.includes(secret), text);
});
