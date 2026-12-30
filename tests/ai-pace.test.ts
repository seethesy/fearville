// How fast AI games are played, and what the pages say about it beforehand.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  roughly,
  tableTimeOf,
  takes,
  takesStill,
} from '../lib/ai-games/pace.ts';
import { FAST, type Speed } from '../lib/ai-games/settings.ts';
import { unpack } from '../lib/ai-games/zip.ts';
import { filesOf } from '../lib/ai-games/library.ts';
import type { GameLog } from '../lib/ai-games/log.ts';
import { runSettings, runner } from './ai-runner.ts';
import { aiSettings, play } from './ai-table.ts';

type GameRow = {
  id: number;
  place: number;
  state: string;
  speed: number;
  real_ms: number;
  table_ms: number;
};
const GAMES = 'SELECT * FROM ai_games ORDER BY id';
type Runner = Awaited<ReturnType<typeof runner>>;
const games = (r: Runner) => r.rows<GameRow>(GAMES);
async function logOf(r: Runner, id: number): Promise<GameLog> {
  const file = (await filesOf(r.db, [id], 'json')).get(`${id}.json`)!;
  return JSON.parse(await unpack(file.data)) as GameLog;
}
/** The log without what only says how it was played. */
const played = ({ game, ...log }: GameLog) => ({
  ...log,
  game: { ...game, speeds: null, realMs: null },
});

void test('the same game comes out at every speed, with the same log', async () => {
  const id = crypto.randomUUID();
  const at = async (speed: Speed) => {
    const r = await runner(runSettings('horrorsPlus', 9, 1, speed), id);
    await r.run();
    const [game] = games(r);
    assert.equal(game.state, 'won');
    return { game, log: await logOf(r, game.id) };
  };
  const slow = await at(1);
  for (const speed of [8, FAST] as const) {
    const quick = await at(speed);
    assert.deepEqual(played(quick.log), played(slow.log));
    assert.deepEqual(quick.log.game.speeds, [speed]);
  }
});

void test('ten players take about half a minute at Fast, and a wake never plays more than a few moments', async () => {
  const r = await runner(
    runSettings('horrors', 10, 8, FAST),
    '00000000-0000-4000-8000-000000000002',
  );
  let before = 0;
  let wakes = 0;
  while (await r.tick()) {
    wakes++;
    const view = await r.keeper.view(0, 0);
    if (!view) break;
    // It rests after every wake, however far behind it is.
    assert.ok(r.object.alarm.at! - r.clock.now >= 200);
    before = view.place;
  }
  assert.equal(before, 8);
  const took = games(r).map((g) => g.real_ms / 1000);
  assert.equal(took.length, 8);
  const mean = took.reduce((a, b) => a + b) / took.length;
  assert.ok(mean > 15 && mean < 45, `${mean} seconds`);
  assert.ok(wakes / 8 < 80, `${wakes} wakes`);
});

void test('a game at Fast is not shown while it plays, and its page has it once it is over', async () => {
  const r = await runner(runSettings('horrors', 5, 2, FAST));
  await r.run(() => games(r).length === 0);
  await r.tick();
  const { game, place, players } = (await r.keeper.view(0, 0))!;
  assert.deepEqual([place, players], [1, 5]);
  assert.deepEqual([game!.seats, game!.events], [[], []]);
  await r.run();
  assert.ok((await logOf(r, games(r)[0].id)).events.length > 20);
});

void test('to and from Fast the speed changes with the next game', async () => {
  const r = await runner(runSettings('horrors', 5, 4, 2));
  const speeds = async () => {
    const { speed, next } = (await r.keeper.view(0, 0))!;
    return [speed, next];
  };
  const until = (n: number) => r.run(() => games(r).length < n);
  await until(1);
  await r.keeper.order({ action: 'speed', speed: FAST });
  assert.deepEqual(await speeds(), [2, FAST]);
  // Its own speed again calls it off, and between the slow ones it changes at
  // once as it always did.
  await r.keeper.order({ action: 'speed', speed: 2 });
  assert.deepEqual(await speeds(), [2, null]);
  await r.keeper.order({ action: 'speed', speed: FAST });
  await r.keeper.order({ action: 'speed', speed: 8 });
  assert.deepEqual(await speeds(), [8, null]);
  await r.keeper.order({ action: 'speed', speed: FAST });
  // It is kept through a restart.
  r.restart();
  await until(2);
  assert.deepEqual(await speeds(), [FAST, null]);
  assert.equal(r.rows<GameRow>('SELECT speed FROM ai_runs')[0].speed, FAST);
  await r.keeper.order({ action: 'speed', speed: 4 });
  assert.deepEqual(await speeds(), [FAST, 4]);
  await until(3);
  assert.deepEqual(await speeds(), [4, null]);
  await r.run();
  assert.deepEqual(
    games(r).map((g) => g.speed),
    [8, FAST, 4, 4],
  );
});

void test('a restart in the middle of a game at Fast changes nothing, and it is saved once', async () => {
  const id = crypto.randomUUID();
  const settings = runSettings('horrorsPlus', 8, 2, FAST);
  const whole = await runner(settings, id);
  await whole.run();
  const broken = await runner(settings, id);
  for (let n = 1; await broken.tick(); n++)
    if (n % 5 === 0) {
      broken.restart();
      broken.clock.now += 60_000;
    }
  assert.equal(games(broken).length, 2);
  for (const [i, game] of games(whole).entries())
    assert.deepEqual(
      played(await logOf(broken, games(broken)[i].id)),
      played(await logOf(whole, game.id)),
    );
});

void test('at Fast a set pauses and stops where it is', async () => {
  const r = await runner(runSettings('horrors', 6, 5, FAST));
  await r.run(() => games(r).length < 2);
  for (let i = 0; i < 4; i++) await r.tick();
  await r.keeper.order({ action: 'pause' });
  assert.equal(r.object.alarm.at, null);
  await r.keeper.order({ action: 'resume' });
  // The longest a wake can be away is what an order has to wait for.
  assert.ok(r.object.alarm.at! - r.clock.now < 5000);
  await r.tick();
  await r.keeper.order({ action: 'stop' });
  assert.equal(await r.tick(), false);
  assert.deepEqual(
    games(r).map((g) => g.state),
    ['won', 'stopped'],
  );
});

void test('what a set takes is estimated from how many play, how many games and how fast', () => {
  // Between two sizes that were measured it is between their times.
  assert.ok(tableTimeOf(5) < tableTimeOf(6));
  assert.ok(tableTimeOf(18) < tableTimeOf(20));
  const set = { players: 10, games: 100, speed: FAST } as const;
  assert.equal(roughly(takes(set)), 'about 55 minutes');
  assert.equal(roughly(takes({ ...set, games: 1 })), 'about 30 seconds');
  assert.equal(roughly(takes({ ...set, speed: 8 })), 'about 10.5 hours');
  assert.equal(roughly(takes({ ...set, speed: 1 })), 'about 3.5 days');
  assert.equal(
    roughly(takes({ ...set, games: 1, speed: 8 })),
    'about 6 minutes',
  );
});

void test('what is left of a set shrinks as it plays, and counts the speed of the games to come', () => {
  const at = (place: number, table: number | null, next: Speed | null = null) =>
    takesStill({
      players: 10,
      games: 10,
      place,
      at: table && table * 60_000,
      speed: 1,
      next,
    });
  assert.ok(at(1, null) > at(1, 30));
  assert.ok(at(1, 30) > at(2, null));
  // A game that is longer than most is never said to be over.
  assert.ok(at(10, 300) > 60_000);
  assert.ok(at(1, null, FAST) < at(1, null) / 5);
});

void test('the times the estimates start from still hold for the bots there are', () => {
  for (const [script, players, n] of [
    ['horrors', 5, 24],
    ['horrors', 10, 10],
  ] as const) {
    let all = 0;
    for (let i = 0; i < n; i++)
      all += play(aiSettings(script, players, `pace-${i}`)).events.at(-1)!.at;
    const share = all / n / tableTimeOf(players);
    assert.ok(share > 0.6 && share < 1.6, `${players} players: ${share}`);
  }
});
