import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  concedeAttempt,
  playAttempt,
  reopenAttempt,
  startAttempt,
  type AttemptWord,
  type Owner,
} from '../lib/puzzles/attempts.ts';
import { AttemptLine, type Send } from '../lib/puzzles/line.ts';
import { wordFrom } from '../lib/puzzles/request.ts';
import type { PuzzleSource } from '../lib/puzzles/types.ts';
import { DEFAULT_GENERATION } from '../lib/rite/generation-settings.ts';
import type { StandalonePuzzle } from '../lib/rite/puzzle.ts';
import { answerSteps } from './puzzle-solving.ts';
import { migratedD1 } from './sqlite-d1.ts';

const owner: Owner = { account: null, guest: 'browser' };

/** A page playing a puzzle on the real store, over a connection to break. */
async function page(t: test.TestContext, change: Partial<PuzzleSource> = {}) {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  t.after(() => mock.timers.reset());
  const { db, sqlite } = migratedD1();
  const attempt = await startAttempt(
    db,
    owner,
    {
      source: 'free',
      pattern: 'board',
      level: 3,
      seed: 'line',
      ...change,
    } as PuzzleSource,
    {
      holder: 'here',
      flags: null,
      generation: async () => ({ revision: 0, settings: DEFAULT_GENERATION }),
      now: Date.now(),
    },
  );
  const wire = { up: true, sent: 0 };
  const words: AttemptWord[] = [];
  const send: Send = async (body) => {
    if (!wire.up) return { status: 0 };
    wire.sent++;
    if (body.action === 'concede')
      try {
        const { id, holder } = body as { id: string; holder: string };
        return {
          status: 200,
          ...(await concedeAttempt(db, owner, { id, holder }, Date.now())),
        };
      } catch (error) {
        return error as Awaited<ReturnType<Send>>;
      }
    const word = wordFrom(body);
    words.push(word);
    try {
      return {
        status: 200,
        state: await playAttempt(db, owner, word, Date.now()),
      };
    } catch (error) {
      return error as Awaited<ReturnType<Send>>;
    }
  };
  const line = new AttemptLine(attempt, 'here', send);
  line.enter();
  const row = () =>
    sqlite.prepare('SELECT * FROM puzzle_attempts').get() as Record<
      string,
      number & string
    >;
  return {
    db,
    attempt,
    line,
    wire,
    words,
    row,
    id: attempt.id,
    solution: answerSteps(JSON.parse(row().puzzle) as StandalonePuzzle),
    /** Lets time pass, with every answer that comes in it. */
    wait: async (ms: number) => {
      for (let left = ms; left > 0; left -= 100) {
        mock.timers.tick(Math.min(100, left));
        for (let i = 0; i < 20; i++) await Promise.resolve();
      }
    },
  };
}

void test('moves reach the server together, each once', async (t) => {
  const p = await page(t);
  p.line.push(p.solution[0]);
  p.line.push(p.solution[1]);
  assert.equal(p.line.view().waiting, true);
  await p.wait(1000);
  assert.deepEqual([p.row().seq, p.row().moves, p.wire.sent], [2, 2, 1]);
  assert.equal(p.line.view().waiting, false);
});

void test('a lost connection keeps the moves, and the solve, until it is back', async (t) => {
  const p = await page(t);
  p.wire.up = false;
  const last = p.solution.length - 1;
  for (const [i, step] of p.solution.entries())
    p.line.push(step, i === last ? 'solve' : undefined);
  await p.wait(5000);
  const { offline, waiting, solved, running } = p.line.view();
  assert.deepEqual(
    [offline, waiting, solved, running],
    [true, true, false, false],
  );
  p.wire.up = true;
  p.line.retry();
  await p.wait(100);
  assert.equal(p.line.view().solved, true);
  assert.equal(p.row().moves, p.solution.length);
  assert.equal(p.line.view().active, p.row().active);
});

void test('a page that goes before its solve is heard leaves what the next one needs to say it, once', async (t) => {
  const p = await page(t);
  p.line.push(p.solution[0]);
  await p.wait(1000);
  assert.equal(p.line.view().deciding, undefined, 'only a solve or a check');
  p.wire.up = false;
  const [, ...rest] = p.solution;
  for (const step of rest.slice(0, -1)) p.line.push(step);
  const solved = Date.now();
  p.line.push(rest.at(-1)!, 'solve');
  const { until, ...word } = p.line.view().deciding!;
  assert.deepEqual(word, { holder: 'here', from: 1, steps: rest });
  assert.equal(until, solved);

  // The next page says it, two seconds later and twice.
  await p.wait(2000);
  for (const idle of [Date.now() - until, 0])
    await playAttempt(
      p.db,
      owner,
      { id: p.id, ...word, run: true, idle },
      Date.now(),
    );
  assert.equal(p.row().moves, p.solution.length);
  assert.equal(p.row().active, 1000);
  assert.ok(p.row().solved);
});

void test('a pause stops the clock at once and resuming starts it', async (t) => {
  const p = await page(t);
  await p.wait(5000);
  p.line.push(p.solution[0]);
  p.line.pause();
  assert.equal(p.line.view().running, false);
  await p.wait(60_000);
  assert.equal(p.row().active, 5000);
  assert.equal(p.row().seq, 1);
  assert.equal(p.line.view().active, 5000);
  p.line.resume();
  await p.wait(45_000);
  // Heard from while nothing is played, so little is lost if it vanishes.
  assert.ok(p.row().active >= 45_000);
  p.line.pause();
  await p.wait(100);
  assert.equal(p.row().active, 50_000);
});

/** The clock agrees with the page's to within a second. */
const near = (active: number, seconds: number) =>
  assert.ok(Math.abs(active - seconds * 1000) <= 1000, `${active} ms`);

void test('a pause that could not be sent does not count the time after it', async (t) => {
  const p = await page(t);
  await p.wait(10_000);
  p.wire.up = false;
  await p.wait(300_000);
  p.line.push(p.solution[0]);
  p.line.pause();
  await p.wait(600_000);
  p.wire.up = true;
  p.line.retry();
  await p.wait(100);
  near(p.row().active, 310);
  near(p.line.view().active, 310);
  assert.deepEqual([p.row().since, p.row().seq], [null, 1]);
  p.line.resume();
  await p.wait(500);
  assert.deepEqual([p.row().seq, p.line.view().waiting], [1, false]);
  // Ordinary play never says that it was idle.
  assert.deepEqual(p.words.filter(({ idle }) => idle !== undefined).length, 1);
});

void test('pauses and play without a connection are told apart once it is back', async (t) => {
  const p = await page(t);
  p.line.pause();
  await p.wait(60_000);
  p.wire.up = false;
  p.line.resume();
  await p.wait(40_000);
  p.line.pause();
  await p.wait(500_000);
  p.line.resume();
  await p.wait(20_000);
  p.wire.up = true;
  p.line.retry();
  await p.wait(100);
  near(p.row().active, 60);
  assert.notEqual(p.row().since, null);
  // Solved with the connection away again: the wait for it is not play.
  p.wire.up = false;
  const last = p.solution.length - 1;
  for (const [i, step] of p.solution.entries())
    p.line.push(step, i === last ? 'solve' : undefined);
  await p.wait(300_000);
  p.wire.up = true;
  await p.wait(20_000);
  assert.equal(p.line.view().solved, true);
  near(p.row().active, 60);
  near(p.line.view().active, 60);
});

void test('a computer that slept with the puzzle open paused it', async (t) => {
  const p = await page(t);
  await p.wait(25_000);
  mock.timers.setTime(Date.now() + 8 * 60 * 60_000);
  await p.wait(200);
  assert.equal(p.line.view().running, false);
  near(p.line.view().active, 25);
  near(p.row().active, 25);
  assert.equal(p.row().since, null);
});

void test('arrow keys in a row are one move until it is sent', async (t) => {
  const p = await page(t);
  p.line.push('b1:4', 'nudge');
  assert.equal(p.line.amendable, true);
  p.line.amend(p.solution[0]);
  await p.wait(2000);
  assert.equal(p.line.amendable, false);
  assert.deepEqual([p.row().steps, p.row().moves], [p.solution[0], 1]);
  p.line.push(p.solution[1], 'nudge');
  p.line.amend(null);
  await p.wait(2000);
  assert.equal(p.row().moves, 1);
});

void test('a check is answered by the server', async (t) => {
  const p = await page(t, { pattern: 'grid', level: 2 });
  p.line.push('=0011223344');
  const wrong = p.line.check();
  await p.wait(200);
  assert.equal(await wrong, false);
  assert.equal(p.row().checks, 1);
  p.line.note({ marked: ['x'] });
  p.wire.up = false;
  p.line.push(p.solution[0]);
  const right = p.line.check();
  await p.wait(2000);
  p.wire.up = true;
  await p.wait(5000);
  assert.equal(await right, true);
  assert.equal(p.line.view().solved, true);
  assert.equal(p.row().notes, '{"marked":["x"]}');
});

void test('leaving tells the server once; opened elsewhere ends the line', async (t) => {
  const p = await page(t);
  await p.wait(2000);
  p.line.push(p.solution[0]);
  await p.line.leave();
  assert.deepEqual(
    [p.row().seq, p.row().since, p.row().active],
    [1, null, 2000],
  );
  assert.equal(p.wire.sent, 1);
  await p.line.leave();
  await p.wait(60_000);
  assert.equal(p.wire.sent, 1, 'and nothing after that');
  await reopenAttempt(p.db, owner, p.id, 'there', Date.now());
  p.line.enter();
  p.line.resume();
  await p.wait(500);
  assert.equal(p.line.view().over, 'elsewhere');
  const { sent } = p.wire;
  await p.wait(60_000);
  assert.equal(p.wire.sent, sent);
});

void test('moves that wait when the puzzle is left are sent all the same', async (t) => {
  const p = await page(t);
  await p.wait(5000);
  p.wire.up = false;
  p.line.push(p.solution[0]);
  p.line.pause();
  await p.wait(10_000);
  p.wire.up = true;
  await p.line.leave();
  assert.deepEqual([p.row().seq, p.row().since], [1, null]);
  near(p.row().active, 5);

  // The server's clock stands still: it starts for the steps and stops.
  p.line.enter();
  p.wire.up = false;
  p.line.resume();
  p.line.push(p.solution[1]);
  await p.line.leave();
  assert.equal(p.row().seq, 1);
  await p.wait(30_000);
  p.wire.up = true;
  await p.wait(20_000);
  assert.deepEqual([p.row().seq, p.row().since], [2, null]);
  near(p.row().active, 5);
  // Opened somewhere else first, it is that page's.
  p.line.enter();
  p.wire.up = false;
  p.line.push(p.solution[2]);
  await p.line.leave();
  await reopenAttempt(p.db, owner, p.id, 'there', Date.now());
  p.wire.up = true;
  await p.wait(20_000);
  assert.deepEqual([p.row().seq, p.row().holder], [2, 'there']);
});

void test('a page the server does not agree with is told so', async (t) => {
  const p = await page(t);
  p.line.push('b1:9');
  await p.wait(500);
  assert.equal(p.line.view().over, 'differs');
});

void test('conceding sends the last steps first and brings the answer', async (t) => {
  const p = await page(t);
  await p.wait(5000);
  p.line.push(p.solution[0]);
  p.line.pause();
  // At once, while the pause itself is still on its way.
  const conceded = p.line.concede();
  await p.wait(500);
  assert.equal(await conceded, undefined);
  const view = p.line.view();
  assert.deepEqual(
    [view.conceded, view.solved, view.running, view.active],
    [true, false, false, 5000],
  );
  assert.deepEqual(view.answer?.steps, [p.solution[0]]);
  assert.equal(view.answer?.solution.length, p.solution.length - 1);
  assert.deepEqual([p.row().seq, p.row().active], [1, 5000]);
  const { sent } = p.wire;
  p.line.resume();
  await p.line.leave();
  await p.wait(60_000);
  assert.equal(p.wire.sent, sent, 'and nothing after that');
});

void test('conceding without a connection says so and leaves the puzzle paused', async (t) => {
  const p = await page(t);
  await p.wait(5000);
  p.wire.up = false;
  p.line.push(p.solution[0]);
  p.line.pause();
  await p.wait(500);
  const lost = p.line.concede();
  await p.wait(500);
  assert.match((await lost)!, /still paused/);
  assert.deepEqual(
    [p.line.view().conceded, p.line.view().running, p.row().conceded],
    [false, false, null],
  );
  p.wire.up = true;
  const again = p.line.concede();
  await p.wait(500);
  assert.equal(await again, undefined);
  // The step that waited was sent before.
  assert.deepEqual([p.row().seq, p.line.view().conceded], [1, true]);
  assert.deepEqual(p.line.view().answer?.steps, [p.solution[0]]);
  near(p.row().active, 5);
});

void test('conceding a paused puzzle whose connection was lost only then keeps it', async (t) => {
  const p = await page(t);
  p.line.pause();
  await p.wait(500);
  p.wire.up = false;
  assert.match((await p.line.concede())!, /still paused/);
  p.wire.up = true;
  p.line.resume();
  p.line.push(p.solution[0]);
  await p.wait(1000);
  assert.deepEqual([p.row().seq, p.row().conceded], [1, null]);
});

void test('a late failed save cannot undo a newer pause acknowledgement', async (t) => {
  const p = await page(t);
  const view = p.attempt;
  const older = Promise.withResolvers<Awaited<ReturnType<Send>>>();
  let calls = 0;
  const line = new AttemptLine(view, 'here', async (body) => {
    if (++calls === 1) return older.promise;
    return {
      status: 200,
      state: await playAttempt(p.db, owner, wordFrom(body), Date.now()),
    };
  });
  line.enter();
  line.push(p.solution[0]);
  await p.wait(500);
  line.push(p.solution[1]);
  line.pause();
  await p.wait(100);
  assert.equal(p.row().seq, 2);
  older.resolve({ status: 0 });
  await p.wait(100);
  assert.equal(line.view().offline, false);
  assert.equal(line.view().waiting, false);
  assert.equal(line.view().running, false);
});
