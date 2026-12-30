// The queue of AI games: one set after another with nobody there, as many at
// once as there are lanes, and what becomes of a set that fails or gets lost.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearStatements,
  gamesLeft,
  readQueue,
  setLanes,
  setOrder,
  setPaused,
} from '../lib/ai-games/queue.ts';
import { each } from '../lib/runtime/cron.ts';
import { night, runSettings } from './ai-runner.ts';

const one = (games = 1) => runSettings('horrors', 5, games);
type Night = ReturnType<typeof night>;
const games = (n: Night) =>
  n.rows<{ run: string; place: number; state: string }>(
    'SELECT run,place,state FROM ai_games ORDER BY id',
  );
const waiting = async (n: Night) =>
  (await readQueue(n.db)).runs
    .filter((r) => r.state === 'waiting')
    .map((r) => r.id);
/** Lets it play to the end, and says how many sets were ever on at once. */
async function most(n: Night) {
  let at = 0;
  await n.run(() => {
    at = Math.max(at, n.in('running').length);
    return true;
  });
  return at;
}

void test('ten sets are played one after another, in order, and each game once', async () => {
  const n = night();
  const ids = [];
  for (let i = 0; i < 10; i++) ids.push(await n.add(one(i === 3 ? 2 : 1)));
  assert.deepEqual(n.in('running'), [ids[0]]);
  assert.deepEqual(await waiting(n), ids.slice(1));
  assert.equal(await gamesLeft(n.db), 11);
  assert.equal(await most(n), 1);
  assert.deepEqual(
    games(n).map((g) => [g.run, g.place, g.state]),
    ids.flatMap((id, i) =>
      i === 3
        ? [
            [id, 1, 'won'],
            [id, 2, 'won'],
          ]
        : [[id, 1, 'won']],
    ),
  );
  assert.deepEqual(n.in('done'), ids);
  assert.equal(await gamesLeft(n.db), 0);
});

void test('with three at once the fourth starts when one ends, and fewer lets the others finish', async () => {
  const n = night();
  await setLanes(n.db, 3).run();
  const ids = [await n.add(one(3))];
  for (let i = 0; i < 5; i++) ids.push(await n.add(one()));
  assert.deepEqual(n.in('running'), ids.slice(0, 3));
  await n.run(() => n.in('done').length === 0);
  assert.equal(n.in('running').length, 3);
  assert.ok(n.in('running').includes(ids[3]));

  await setLanes(n.db, 1).run();
  await n.move();
  const on = n.in('running');
  assert.equal(on.length, 3);
  await n.run(() => n.in('running').length > 1);
  // Two of the three ended, and nothing took their place.
  assert.deepEqual(await waiting(n), ids.slice(4));
  assert.equal(await most(n), 1);
  assert.equal(n.in('done').length, 6);
  // More of them start the next at once.
  for (let i = 0; i < 3; i++) await n.add(one());
  await setLanes(n.db, 5).run();
  await n.move();
  assert.equal(n.in('running').length, 3);
});

void test('a paused queue finishes what plays and starts nothing, then goes on where it was', async () => {
  const n = night();
  const ids = [await n.add(one()), await n.add(one()), await n.add(one())];
  await setPaused(n.db, true).run();
  await n.run();
  assert.deepEqual(n.in('done'), [ids[0]]);
  assert.deepEqual(await waiting(n), ids.slice(1));
  // Neither a new set nor the hourly look starts anything.
  ids.push(await n.add(one()));
  n.clock.now += 3_600_000;
  await n.check();
  assert.deepEqual(n.in('running'), []);
  await setPaused(n.db, false).run();
  await n.move();
  assert.deepEqual(n.in('running'), [ids[1]]);
  await n.run();
  assert.deepEqual(n.in('done'), ids);
});

void test('the sets that wait are put in another order, removed and cleared', async () => {
  const n = night();
  const [a, b, c, d] = [
    await n.add(one()),
    await n.add(one()),
    await n.add(one()),
    await n.add(one()),
  ];
  // One that is played by now keeps out of it.
  await setOrder(n.db, [d, a, b, c]).run();
  assert.deepEqual(await waiting(n), [d, b, c]);
  const e = await n.add(one());
  assert.deepEqual(await waiting(n), [d, b, c, e]);
  await n.db.batch(clearStatements(n.db, b));
  await n.db.batch(clearStatements(n.db, a));
  assert.deepEqual(await waiting(n), [d, c, e]);
  assert.deepEqual(n.in('running'), [a]);
  await n.db.batch(clearStatements(n.db, null));
  await n.run();
  assert.deepEqual(
    games(n).map((g) => g.run),
    [a],
  );
});

void test('a restart in the middle costs no game and saves none twice', async () => {
  const n = night();
  const ids = [await n.add(one(2)), await n.add(one(2))];
  let ticks = 0;
  while (await n.tick())
    if (++ticks % 25 === 0) {
      n.restart(`build-${ticks}`);
      n.clock.now += 60_000;
    }
  assert.ok(ticks > 100);
  assert.deepEqual(
    games(n).map((g) => [g.run, g.place, g.state]),
    ids.flatMap((id) => [
      [id, 1, 'won'],
      [id, 2, 'won'],
    ]),
  );
});

void test('a set that cannot be saved is marked and the next one starts', async (t) => {
  t.mock.method(console, 'error', () => {});
  const n = night();
  const bad = await n.add(one(3));
  const next = await n.add(one());
  n.sqlite.exec(
    `CREATE TRIGGER full BEFORE UPDATE ON ai_games WHEN NEW.run='${bad}' AND NEW.state='won'
     BEGIN SELECT RAISE(ABORT,'no room'); END`,
  );
  await n.run();
  assert.deepEqual(n.in('failed'), [bad]);
  assert.deepEqual(n.in('done'), [next]);
  const [run] = (await readQueue(n.db)).runs;
  assert.equal(run.why, 'it could not be saved');
  assert.deepEqual(
    games(n).map((g) => [g.run, g.state]),
    [
      [bad, 'stopped'],
      [next, 'won'],
    ],
  );
  // It stays until an admin takes it out, and its game after that.
  await n.db.batch(clearStatements(n.db, bad));
  assert.deepEqual((await readQueue(n.db)).runs, []);
  assert.deepEqual(n.in('stopped'), [bad]);
});

void test('a set this build cannot play is skipped within a minute', async (t) => {
  t.mock.method(console, 'error', () => {});
  const n = night();
  const gone = one();
  gone.roles = { from: 'preset', preset: 'no such preset' };
  const bad = await n.add(gone);
  const next = await n.add(one());
  const from = n.clock.now;
  await n.run(() => !n.in('failed').length);
  assert.ok(n.clock.now - from < 60_000);
  assert.equal(
    (await readQueue(n.db)).runs.at(-1)?.why,
    'this version of the app cannot play it',
  );
  assert.deepEqual(n.in('failed'), [bad]);
  await n.db.batch(clearStatements(n.db, bad));
  // It never had a game, so nothing of it is left.
  assert.deepEqual(n.in('stopped'), []);
  await n.run();
  assert.deepEqual(n.in('done'), [next]);
});

void test('the hourly look moves on a queue nobody told, and starts what never began', async () => {
  const n = night();
  const ids = [await n.add(one()), await n.add(one()), await n.add(one())];
  n.world.cut = true;
  await n.run();
  assert.deepEqual(n.in('done'), [ids[0]]);
  assert.deepEqual(n.in('running'), []);
  n.world.cut = false;
  await n.check();
  assert.deepEqual(n.in('running'), [ids[1]]);

  // Its alarm is lost: it goes on from where it was.
  await n.tick();
  n.objectOf(ids[1]).alarm.at = null;
  assert.equal(await n.tick(), false);
  n.clock.now += 3_600_000;
  await n.check();
  await n.run(() => !n.in('done').includes(ids[1]));
  assert.deepEqual(n.in('running'), [ids[2]]);

  // Its object was never reached, so it begins now.
  const lost = n.objectOf(ids[2]);
  await lost.storage.deleteAll();
  lost.alarm.at = null;
  n.restart();
  n.sqlite.exec(`DELETE FROM ai_games WHERE run='${ids[2]}'`);
  // Not before it had a minute to be reached in.
  await n.check();
  assert.equal(await n.tick(), false);
  n.clock.now += 3_600_000;
  await n.check();
  await n.run();
  assert.deepEqual(n.in('done'), ids);
  assert.equal(games(n).length, 3);
});

void test('a set that was lost halfway failed, and the queue goes on', async () => {
  const n = night();
  const ids = [await n.add(one(2)), await n.add(one())];
  await n.run(() => games(n).length < 2);
  const lost = n.objectOf(ids[0]);
  await lost.storage.deleteAll();
  lost.alarm.at = null;
  n.restart();
  n.clock.now += 3_600_000;
  await n.check();
  await n.run();
  assert.deepEqual([n.in('failed'), n.in('done')], [[ids[0]], [ids[1]]]);
  assert.deepEqual(
    games(n).map((g) => g.state),
    ['won', 'stopped', 'won'],
  );
});

void test('sets from before there was a queue count as played', async () => {
  const n = night();
  const old = [crypto.randomUUID(), crypto.randomUUID()];
  for (const id of old) {
    n.sqlite.exec(
      `INSERT INTO ai_runs(id,settings,games,speed,state,created)
       VALUES ('${id}','${JSON.stringify(one())}',1,8,'running',${n.clock.now})`,
    );
    await n.objectOf(id).keeper.start(id, one());
  }
  const next = await n.add(one());
  assert.deepEqual(await waiting(n), [next]);
  assert.equal(await gamesLeft(n.db), 3);
  await n.run();
  assert.deepEqual(n.in('done'), [...old, next]);
});

void test('an object that cannot be reached holds up no other set', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const n = night();
  await setLanes(n.db, 2).run();
  const { start } = n.objects;
  let refuses = 1;
  n.objects.start = async (id, settings) => {
    if (refuses-- > 0) throw Error('moved');
    return start(id, settings);
  };
  // Once is tried again there and then.
  const first = await n.add(one());
  assert.equal(logged.mock.callCount(), 0);
  refuses = 2;
  const away = await n.add(one());
  assert.equal(logged.mock.callCount(), 1);
  assert.deepEqual(n.in('running'), [first, away]);
  await n.run();
  assert.deepEqual(n.in('done'), [first]);
  n.clock.now += 3_600_000;
  await n.check();
  await n.run();
  assert.deepEqual(n.in('done'), [first, away]);
});

void test('one job of the cron trigger that fails holds up none of the others', async () => {
  const did: string[] = [];
  const job =
    (name: string, fails = false) =>
    async () => {
      did.push(name);
      if (fails) throw Error(name);
    };
  await each(job('a'), job('b'));
  await assert.rejects(each(job('c', true), job('d')), /^Error: c$/);
  await assert.rejects(
    each(job('e', true), job('f', true), job('g')),
    (e: AggregateError) => e.errors.length === 2,
  );
  assert.deepEqual(did, ['a', 'b', 'c', 'd', 'e', 'f', 'g']);
});
