import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  playAttempt,
  reopenAttempt,
  startAttempt,
  type Owner,
} from '../lib/puzzles/attempts.ts';
import { AttemptLine, type Said, type Send } from '../lib/puzzles/line.ts';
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
  const send: Send = async (body) => {
    if (!wire.up) return { status: 0 };
    wire.sent++;
    const { action, id, holder } = body as Record<string, string>;
    try {
      return action === 'open'
        ? {
            status: 200,
            attempt: await reopenAttempt(db, owner, id, holder, Date.now()),
          }
        : {
            status: 200,
            state: await playAttempt(db, owner, wordFrom(body), Date.now()),
          };
    } catch (error) {
      return error as Said;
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
    line,
    wire,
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

void test('a pause that could not be sent does not count the time after it', async (t) => {
  const p = await page(t);
  await p.wait(10_000);
  p.wire.up = false;
  p.line.push(p.solution[0]);
  p.line.pause();
  await p.wait(600_000);
  p.wire.up = true;
  p.line.retry();
  await p.wait(100);
  assert.ok(p.row().active <= 30_000);
  assert.equal(p.row().since, null);
  // The move made before it goes with the clock's start.
  p.line.resume();
  await p.wait(500);
  assert.deepEqual([p.row().seq, p.line.view().waiting], [1, false]);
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
  await reopenAttempt(p.db, owner, p.id, 'there', Date.now());
  p.line.enter();
  p.line.resume();
  await p.wait(500);
  assert.equal(p.line.view().over, 'elsewhere');
  const { sent } = p.wire;
  await p.wait(60_000);
  assert.equal(p.wire.sent, sent);
});

void test('a page the server does not agree with is told so', async (t) => {
  const p = await page(t);
  p.line.push('b1:9');
  await p.wait(500);
  assert.equal(p.line.view().over, 'differs');
});
