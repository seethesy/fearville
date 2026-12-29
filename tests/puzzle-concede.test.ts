import test from 'node:test';
import assert from 'node:assert/strict';
import {
  claimAttempts,
  concedeAttempt,
  playAttempt,
  reopenAttempt,
  startAttempt,
  type Owner,
} from '../lib/puzzles/attempts.ts';
import { sendChallenges } from '../lib/puzzles/challenges.ts';
import {
  canUndo,
  answers,
  replay,
  RESET,
  startRun,
  takeStep,
  type Run,
} from '../lib/puzzles/run.ts';
import { puzzleShelf } from '../lib/puzzles/shelf.ts';
import { solutionFrom } from '../lib/puzzles/solution.ts';
import type { PuzzleSource } from '../lib/puzzles/types.ts';
import { DEFAULT_GENERATION } from '../lib/rite/generation-settings.ts';
import { pour, solveLab } from '../lib/rite/lab.ts';
import type { StandalonePuzzle } from '../lib/rite/puzzle.ts';
import { pruneExpired } from '../lib/runtime/expiry.ts';
import { answerSteps } from './puzzle-solving.ts';
import { migratedD1 } from './sqlite-d1.ts';

const DAY = 24 * 60 * 60 * 1000;
const guest: Owner = { account: null, guest: 'browser' };
const ann: Owner = { account: 'ann', guest: null };
const bob: Owner = { account: 'bob', guest: null };
const free: PuzzleSource = {
  source: 'free',
  pattern: 'board',
  level: 3,
  seed: 'one',
};

function room() {
  const { db, sqlite } = migratedD1();
  for (const id of ['ann', 'bob'])
    sqlite
      .prepare("INSERT INTO accounts(id,name,email,created) VALUES (?,?,'',0)")
      .run(id, id);
  const stored = (id: string) =>
    sqlite.prepare('SELECT * FROM puzzle_attempts WHERE id=?').get(id) as
      | Record<string, never>
      | undefined;
  const puzzle = (id: string) =>
    JSON.parse(stored(id)!.puzzle) as StandalonePuzzle;
  return {
    db,
    sqlite,
    stored,
    puzzle,
    start: (owner: Owner, wanted: PuzzleSource, now: number) =>
      startAttempt(db, owner, wanted, {
        holder: 'page',
        flags: null,
        generation: async () => ({ revision: 0, settings: DEFAULT_GENERATION }),
        now,
      }),
    play: (
      owner: Owner,
      id: string,
      steps: string[],
      now: number,
      change = {},
    ) =>
      playAttempt(
        db,
        owner,
        { id, holder: 'page', from: 0, steps, ...change },
        now,
      ),
    concede: (owner: Owner, id: string, now: number, holder = 'page') =>
      concedeAttempt(db, owner, { id, holder }, now),
    shelf: (owner: Owner, now: number) =>
      puzzleShelf(db, owner, { guest: null, flags: null, now }),
  };
}
/** Every step is allowed, and the last position is the solved one. */
function solves(puzzle: StandalonePuzzle, from: string[], solution: string[]) {
  let run: Run | null = replay(puzzle, from, { moves: 0, checks: 0 });
  for (const step of solution) run = run && takeStep(puzzle, run, step);
  assert.ok(run);
  assert.ok(canUndo(puzzle) ? run.solved : answers(puzzle, run.position));
}

for (const pattern of ['board', 'lab', 'grid'] as const)
  void test(`${pattern}: conceding answers a solution from where the puzzle stood`, async () => {
    const r = room();
    const { id } = await r.start(ann, { ...free, pattern, level: 5 }, 0);
    const puzzle = r.puzzle(id);
    const half =
      pattern === 'grid'
        ? solutionFrom(puzzle, startRun(puzzle).position).slice(0, 3)
        : answerSteps(puzzle).slice(0, 4);
    await r.play(ann, id, half, 5000, { run: false });
    const { state, answer } = await r.concede(ann, id, 9000);
    assert.deepEqual(
      [state.conceded, state.solved, state.running, state.active, state.score],
      [true, false, false, 5000, undefined],
    );
    assert.deepEqual(answer!.steps, half);
    assert.ok(!answer!.solution.includes(RESET));
    solves(puzzle, half, answer!.solution);
    const row = r.stored(id)!;
    assert.deepEqual(
      [row.conceded, row.solved, row.total, row.since, row.expires],
      [9000, null, null, null, null],
    );
  });

void test('a case with wrong pieces on the street is put right piece by piece', async () => {
  const r = room();
  const { id } = await r.start(
    ann,
    { ...free, pattern: 'grid', level: 6, seed: undefined },
    0,
  );
  const puzzle = r.puzzle(id);
  const { scope } = puzzle.grid!;
  const wrong = `=${[0, 1, 2, 3, 4]
    .map((place) => {
      const at = scope!.places.indexOf(place);
      const who = at < 0 ? -1 : scope!.suspects[at];
      const own = place === scope!.scene ? 15 : -1;
      return [who, own].map((n) => (n < 0 ? '-' : n.toString(36))).join('');
    })
    .join('')}`;
  await r.play(ann, id, [wrong], 10, { run: false });
  const { answer } = await r.concede(ann, id, 20);
  solves(puzzle, [wrong], answer!.solution);
});

void test('a laboratory at a dead end goes back to its start first', async () => {
  const r = room();
  const { id } = await r.start(ann, { ...free, pattern: 'lab', level: 6 }, 0);
  const puzzle = r.puzzle(id);
  // Any pour, never back where the last one came from, until nothing helps.
  let vials = puzzle.lab!.vials;
  const steps: string[] = [];
  for (let n = 0; solveLab(vials) !== null; n++) {
    const pours = vials.flatMap(({ id: from }) =>
      vials.flatMap(({ id: to }) => {
        const after = pour(vials, { from, to });
        return after ? [{ step: `${from}>${to}`, after }] : [];
      }),
    );
    const next = pours[(n * 7) % pours.length];
    steps.push(next.step);
    vials = next.after;
    assert.ok(n < 300);
  }
  await r.play(ann, id, steps, 10, { run: false });
  const { answer } = await r.concede(ann, id, 20);
  assert.equal(answer!.solution[0], RESET);
  assert.equal(answer!.solution.lastIndexOf(RESET), 0);
  solves(puzzle, steps, answer!.solution);
});

void test('the solution is told of a conceded puzzle only, to its own player', async () => {
  const r = room();
  const first = await r.start(ann, free, 0);
  for (const other of [bob, guest, { account: null, guest: null }])
    await assert.rejects(r.concede(other, first.id, 10), {
      code: 'ATTEMPT_GONE',
    });
  // The page that no longer holds the puzzle cannot give it up.
  await assert.rejects(r.concede(ann, first.id, 10, 'other'), {
    code: 'ATTEMPT_ELSEWHERE',
  });
  assert.equal(r.stored(first.id)!.conceded, null);
  await r.play(ann, first.id, answerSteps(r.puzzle(first.id)), 1000);
  const before = r.stored(first.id);
  const late = await r.concede(ann, first.id, 2000);
  assert.deepEqual([late.state.solved, late.answer], [true, undefined]);
  assert.deepEqual(r.stored(first.id), before);

  const second = await r.start(ann, { ...free, seed: 'two' }, 3000);
  const { answer } = await r.concede(ann, second.id, 4000);
  assert.ok(answer!.solution.length);
  const back = await reopenAttempt(r.db, ann, second.id, 'later', 5000);
  assert.deepEqual([back.conceded, back.running], [true, false]);
  assert.doesNotMatch(JSON.stringify(back), /solution|answer|"par"/);
});

void test('a repeated or late request changes nothing', async () => {
  const r = room();
  const { id } = await r.start(ann, free, 0);
  const [step] = answerSteps(r.puzzle(id));
  const once = await r.concede(ann, id, 1000);
  const row = r.stored(id);
  assert.deepEqual(await r.concede(ann, id, 2000), once);
  assert.deepEqual(await r.concede(ann, id, 3000, 'other'), once);
  // Neither does a step that was still on its way.
  assert.deepEqual(await r.play(ann, id, [step], 4000), once.state);
  assert.deepEqual(r.stored(id), row);
});

void test('a conceded puzzle is over, and solving its board later is a replay', async () => {
  const r = room();
  const { id } = await r.start(ann, free, 0);
  await r.play(ann, id, [], 1000, { run: false, leave: true });
  assert.equal((await r.shelf(ann, 1500)).unfinished.length, 1);
  await r.concede(ann, id, 2000);
  assert.deepEqual((await r.shelf(ann, 3000)).unfinished, []);
  // Leaving another one unfinished does not take it away.
  const other = await r.start(ann, { ...free, seed: 'two' }, 3000);
  await r.play(ann, other.id, [], 3500, { run: false, leave: true });
  assert.ok(r.stored(id));
  const board = await r.start(ann, free, 4000);
  assert.notEqual(board.id, id);
  const again = await r.start(ann, { ...free, replayOf: id }, 4500);
  for (const next of [board, again]) {
    assert.deepEqual(next.puzzle, board.puzzle);
    const state = await r.play(
      ann,
      next.id,
      answerSteps(r.puzzle(next.id)),
      9000,
    );
    assert.deepEqual([state.solved, state.replayed], [true, true]);
  }
  assert.equal(
    (await r.shelf(ann, 9500)).results!.reduce((n, row) => n + row.played, 0),
    0,
  );
});

void test('a conceded campaign level opens nothing, and can be solved later', async () => {
  const r = room();
  const level = (stage: number): PuzzleSource => ({
    source: 'campaign',
    pattern: 'board',
    stage,
  });
  const one = await r.start(ann, level(1), 0);
  await r.concede(ann, one.id, 1000);
  await assert.rejects(r.start(ann, level(2), 2000), /Solve the level before/);
  const shelf = (await r.shelf(ann, 2000)).campaign[0];
  assert.deepEqual([shelf.solved, shelf.unfinished], [[], []]);
  const again = await r.start(ann, level(1), 3000);
  assert.notEqual(again.id, one.id);
  await r.play(ann, again.id, answerSteps(r.puzzle(again.id)), 4000);
  const after = (await r.shelf(ann, 5000)).campaign[0];
  assert.deepEqual(after.solved, [1]);
  assert.equal(after.best?.[1].stars, 3);
  await r.start(ann, level(2), 6000);
});

void test('a conceded challenge reads so for both, under the finished ones', async () => {
  const r = room();
  r.sqlite.exec("INSERT INTO friendships VALUES ('ann','bob','accepted',0,0)");
  const sent = [];
  for (const [i, seed] of ['one', 'two'].entries()) {
    const { id } = await r.start(ann, { ...free, seed }, 0);
    await r.play(ann, id, answerSteps(r.puzzle(id)), 1000);
    await sendChallenges(r.db, 'ann', id, ['bob'], 2000 + i);
    sent.push(id);
  }
  const [newer, older] = (await r.shelf(bob, 3000)).challenges!;
  const wanted = (challenge: string) =>
    ({ source: 'challenge', challenge }) as const;
  const conceded = await r.start(bob, wanted(newer.id), 4000);
  await r.concede(bob, conceded.id, 5000);
  const solved = await r.start(bob, wanted(older.id), 6000);
  await r.play(bob, solved.id, answerSteps(r.puzzle(solved.id)), 7000);
  const replayed = await r.start(bob, { ...free, replayOf: conceded.id }, 8000);
  await r.play(bob, replayed.id, answerSteps(r.puzzle(replayed.id)), 9000);
  await assert.rejects(r.start(bob, wanted(newer.id), 9500));
  for (const who of [ann, bob]) {
    const rows = (await r.shelf(who, 10_000)).challenges!;
    assert.deepEqual(
      rows.map((row) => [row.id, row.conceded, row.result !== null]),
      [
        [older.id, undefined, true],
        [newer.id, true, false],
      ],
    );
  }
});

void test('a guest’s conceded puzzle moves to the account and stays there', async () => {
  const r = room();
  const { id } = await r.start(guest, free, 0);
  await r.concede(guest, id, 1000);
  assert.equal(r.stored(id)!.expires, 1000 + 365 * DAY);
  await pruneExpired(r.db, 60 * DAY);
  await claimAttempts(r.db, 'ann', 'browser');
  await pruneExpired(r.db, 400 * DAY);
  const row = r.stored(id)!;
  assert.deepEqual(
    [row.account, row.conceded, row.expires, row.guest_solve],
    ['ann', 1000, null, 1],
  );
  // Conceded while signed in, it counts.
  const own = await r.start(ann, { ...free, seed: 'two' }, 0);
  await r.concede(ann, own.id, 1000);
  assert.equal(r.stored(own.id)!.guest_solve, null);
});
