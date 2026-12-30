import test from 'node:test';
import assert from 'node:assert/strict';
import {
  claimAttempts,
  concedeAttempt,
  reopenAttempt,
  type Owner,
} from '../lib/puzzles/attempts.ts';
import { sendChallenges } from '../lib/puzzles/challenges.ts';
import { savePuzzle } from '../lib/puzzles/saves.ts';
import { openPuzzle } from '../lib/puzzles/open.ts';
import type { RoomPuzzle } from '../lib/puzzles/room-deals.ts';
import { RESET, startPosition, UNDO } from '../lib/puzzles/run.ts';
import { solutionFrom } from '../lib/puzzles/solution.ts';
import type { PuzzleSource } from '../lib/puzzles/types.ts';
import { ALL_ON, ann, bob, guest, room } from './attempts-room.ts';

const GAMES = ['souls', 'seal'] as const;
const names = { souls: 'Lost Souls', seal: 'Seal of Warding' };
type Room = ReturnType<typeof room>;
const puzzleOf = (r: Room, id: string) =>
  JSON.parse(r.stored(id)!.puzzle) as RoomPuzzle;
/** The steps of a dealt board's own answer, from its start. */
const answerOf = (puzzle: RoomPuzzle) =>
  solutionFrom(puzzle, startPosition(openPuzzle(puzzle)));
const free = (pattern: 'souls' | 'seal', level: 1 | 4 = 1): PuzzleSource => ({
  source: 'free',
  pattern,
  level,
  seed: 'moor',
});

void test('both games are dealt, played, solved once and scored at the first and the last level', async () => {
  for (const pattern of GAMES)
    for (const level of [1, 4] as const) {
      const r = room(ALL_ON);
      const attempt = await r.start(ann, free(pattern, level), 0);
      assert.deepEqual([attempt.pattern, attempt.level], [pattern, level]);
      const steps = answerOf(puzzleOf(r, attempt.id));
      const word = { id: attempt.id, steps };
      const state = await r.play(ann, word, 60_000);
      assert.equal(state.solved, true);
      assert.equal(state.checks, 0);
      assert.equal(state.score?.effort, 50_000);
      assert.equal(state.score?.modifier, (level + 1) / 2);
      // The same solve again, and a forged one, change nothing.
      assert.deepEqual(await r.play(ann, word, 70_000), state);
      const shelf = await r.shelf(ann, 80_000);
      assert.deepEqual(
        shelf.results?.map((row) => [row.pattern, row.level, row.played]),
        [[pattern, level, 1]],
      );
    }
});

void test('an incorrect path is charged once, stays through a reset and a save, and a detour that seals a soul off counts too', async () => {
  const r = room(ALL_ON);
  // Two souls side by side, each with its grave across from it.
  const board = {
    game: 'souls' as const,
    version: 1 as const,
    mask: ['###', '###', '###'],
    pairs: [
      { mark: 'moon' as const, soul: '0:0' as const, grave: '2:0' as const },
      { mark: 'star' as const, soul: '0:2' as const, grave: '2:2' as const },
    ],
  };
  const { id } = await r.start(ann, free('souls'), 0);
  r.sqlite
    .prepare('UPDATE puzzle_attempts SET puzzle=? WHERE id=?')
    .run(JSON.stringify({ ...puzzleOf(r, id), board, answer: [] }), id);
  const partner = ['s0/0:0', 'd0/0:1', 'd0/0:2'];
  let state = await r.play(ann, { id, steps: partner }, 1000);
  assert.equal(state.checks, 1);
  // The same request again, after its answer was lost.
  state = await r.play(ann, { id, steps: partner }, 1100);
  assert.equal(state.checks, 1);
  // The same mistake on purpose is a mistake again.
  state = await r.play(ann, { id, from: 3, steps: ['d0/0:2'] }, 1200);
  assert.equal(state.checks, 2);
  // Undone, reset, left and opened on another page.
  state = await r.play(ann, { id, from: 4, steps: [UNDO, RESET] }, 1300);
  assert.equal(state.checks, 2);
  await r.play(ann, { id, from: 6, run: false }, 1400);
  assert.equal((await reopenAttempt(r.db, ann, id, 'page', 1500)).checks, 2);
  // A legal way round is no mistake.
  const round = ['s0/0:0', 'd0/0:1', 'd0/1:1', 'd0/2:1', 'd0/2:0'];
  const home = ['s1/0:2', 'd1/1:2', 'd1/2:2'];
  state = await r.play(
    ann,
    { id, from: 6, steps: [...round, ...home], run: true },
    2000,
  );
  assert.equal(state.solved, true);
  assert.deepEqual([state.checks, state.score?.effort], [2, 30_000]);
  assert.equal(r.stored(id)!.checks, 2);
});

void test('each formed ward that is lifted, undone or reset is charged, and a draft is not', async () => {
  const r = room(ALL_ON);
  const board = {
    game: 'seal' as const,
    version: 1 as const,
    mask: ['########'],
    size: 2,
  };
  const { id } = await r.start(ann, free('seal'), 0);
  r.sqlite
    .prepare('UPDATE puzzle_attempts SET puzzle=? WHERE id=?')
    .run(JSON.stringify({ ...puzzleOf(r, id), board, answer: [] }), id);
  let from = 0;
  let now = 1000;
  const send = async (steps: string[]) => {
    const state = await r.play(ann, { id, from, steps }, (now += 1000));
    from += steps.length;
    // Said twice, it counts once.
    const again = await r.play(
      ann,
      { id, from: from - steps.length, steps },
      (now += 1000),
    );
    assert.equal(again.checks, state.checks);
    return state;
  };
  const ward = (at: number) => [`w${at}:0`, `w${at}:0>${at + 1}:0`];
  // A draft, erased; then a ward, lifted.
  assert.equal((await send(['w0:0', 'we'])).checks, 0);
  assert.equal((await send([...ward(0), 'wl'])).checks, 1);
  // Undo gives it back for nothing, and lifting it again is a mistake again.
  assert.equal((await send([UNDO])).checks, 1);
  assert.equal((await send(['wl'])).checks, 2);
  // Undoing what formed a ward.
  assert.equal((await send([...ward(2), UNDO])).checks, 3);
  assert.equal((await send([RESET])).checks, 3);
  // Three wards and two drafts, reset at once.
  const three = [...ward(0), ...ward(2), ...ward(4), 'w6:0', 'w7:0'];
  assert.equal((await send([...three, RESET])).checks, 6);
  const state = await r.play(
    ann,
    { id, from, steps: [0, 2, 4, 6].flatMap(ward) },
    now + 1000,
  );
  assert.equal(state.solved, true);
  assert.deepEqual([state.checks, state.score?.effort], [6, 10_000]);
  const { score } = r.stored(id)!;
  assert.equal(JSON.parse(score).points.effort, 10_000);
});

void test('two drafts and a mistake come back on another device, a guest’s as well as an account’s', async () => {
  for (const owner of [ann, guest] as Owner[]) {
    const r = room(ALL_ON);
    const { id } = await r.start(owner, free('seal'), 0);
    const puzzle = puzzleOf(r, id);
    const [first, second, third] = puzzle.answer;
    const steps = answerOf({ ...puzzle, answer: [first] });
    const drafts = [`w${second[0]}`, `w${third[0]}`];
    await r.play(owner, { id, steps: [...steps, 'wl', UNDO, ...drafts] }, 5000);
    await r.play(
      owner,
      { id, from: steps.length + 4, run: false, leave: true },
      6000,
    );
    const again = await r.start(owner, free('seal'), 90_000, 'other');
    assert.equal(again.id, id);
    assert.deepEqual(
      [again.checks, again.active, again.running],
      [1, 6000, false],
    );
    assert.deepEqual(again.steps.slice(-2), drafts);
    assert.doesNotMatch(JSON.stringify(again), /"answer"/);
  }
});

void test('a link opens the same board for another player, and names no revision that is not there', async () => {
  for (const pattern of GAMES) {
    const r = room(ALL_ON);
    const mine = await r.start(ann, { source: 'free', pattern, level: 2 }, 0);
    const { seed, revision, level } = mine;
    const link = { source: 'free', pattern, level, seed, revision } as const;
    const theirs = await r.start(bob, link, 0);
    assert.notEqual(theirs.id, mine.id);
    assert.deepEqual(theirs.puzzle, mine.puzzle);
    await assert.rejects(
      r.start(bob, { ...link, revision: 99 }, 0),
      /newer version of Fearville/,
    );
    await assert.rejects(
      r.start(bob, link, 0, 'page', null),
      /not available right now/,
    );
  }
});

void test('a saved puzzle and a challenge keep the board, and each player has their own attempt', async () => {
  for (const pattern of GAMES) {
    const r = room(ALL_ON);
    const mine = await r.start(ann, free(pattern), 0);
    const steps = answerOf(puzzleOf(r, mine.id));
    await r.play(ann, { id: mine.id, steps }, 5000);
    await savePuzzle(r.db, 'ann', mine.id, 5000);
    const [kept] = (await r.shelf(ann, 6000)).saved;
    assert.deepEqual([kept.pattern, kept.solved], [pattern, true]);
    const saved = await r.start(ann, { source: 'saved', save: kept.id }, 7000);
    assert.deepEqual(saved.puzzle, mine.puzzle);
    r.sqlite
      .prepare(
        "INSERT INTO friendships(requester,addressee,status,created,updated) VALUES ('ann','bob','accepted',0,0)",
      )
      .run();
    await sendChallenges(r.db, 'ann', mine.id, ['bob'], 8000);
    const [sent] = (await r.shelf(bob, 9000)).challenges!;
    const dared = await r.start(
      bob,
      { source: 'challenge', challenge: sent.id },
      9000,
    );
    assert.deepEqual(dared.puzzle, mine.puzzle);
    assert.deepEqual([dared.steps, dared.moves], [[], 0]);
    const won = await r.play(bob, { id: dared.id, steps }, 10_000);
    assert.ok(won.score);
    const [duel] = (await r.shelf(ann, 11_000)).challenges!;
    assert.equal(duel.result, won.score.total);
  }
});

void test('a conceded board is solved from where it stands, or from its start when that is no way on', async () => {
  for (const pattern of GAMES) {
    const r = room(ALL_ON);
    const { id } = await r.start(ann, free(pattern), 0);
    const puzzle = puzzleOf(r, id);
    const all = answerOf(puzzle);
    const part = answerOf({ ...puzzle, answer: puzzle.answer.slice(0, 1) });
    await r.play(ann, { id, steps: part }, 1000);
    const { state, answer } = await concedeAttempt(
      r.db,
      ann,
      { id, holder: 'page' },
      2000,
    );
    assert.deepEqual([state.solved, state.conceded], [false, true]);
    assert.notEqual(answer!.solution[0], RESET);
    assert.equal(answer!.solution.length, all.length - part.length);
    // A draft of the player's own across the answer: back to the start.
    const other = await r.start(bob, free(pattern), 0);
    const last = puzzle.answer.at(-1)!;
    const across =
      pattern === 'souls'
        ? [`s0/${puzzle.answer[0][0]}`, `d0/${puzzle.answer[0][1]}`]
        : [`w${last[0]}`];
    await r.play(bob, { id: other.id, steps: across }, 1000);
    const said = await concedeAttempt(
      r.db,
      bob,
      { id: other.id, holder: 'page' },
      2000,
    );
    const { solution } = said.answer!;
    assert.deepEqual(
      solution,
      pattern === 'souls' ? all : [RESET, ...all],
      names[pattern],
    );
  }
});

void test('the ten stages of both campaigns open one after another, at difficulty 1', async () => {
  for (const pattern of GAMES) {
    const r = room(ALL_ON);
    const stage = (number: number): PuzzleSource => ({
      source: 'campaign',
      pattern,
      stage: number,
    });
    const locked = /Solve the level before this one/;
    await assert.rejects(r.start(ann, stage(2), 0), locked);
    // Neither a free board nor a stage from a link opens the next one.
    const practice = await r.start(
      ann,
      {
        source: 'free',
        pattern,
        level: 1,
        revision: 0,
        practice: true,
        seed: `campaign-${pattern}-1`,
      },
      0,
    );
    const dealt = await r.start(ann, free(pattern), 0);
    for (const { id } of [practice, dealt])
      await r.play(ann, { id, steps: answerOf(puzzleOf(r, id)) }, 1000);
    assert.equal(practice.practice, true);
    await assert.rejects(r.start(ann, stage(2), 2000), locked);
    let now = 10_000;
    for (let number = 1; number <= 10; number++) {
      const opened = await r.start(ann, stage(number), now);
      assert.deepEqual(
        [opened.stage, opened.stages, opened.level],
        [number, 10, 1],
      );
      const steps = answerOf(puzzleOf(r, opened.id));
      const state = await r.play(ann, { id: opened.id, steps }, (now += 5000));
      assert.equal(state.solved, true, `${pattern} ${number}`);
      assert.equal(state.score?.modifier, 1);
    }
    await assert.rejects(r.start(ann, stage(11), now), /no such level/);
    const of = async (owner: Owner) =>
      (await r.shelf(owner, now)).campaign.find(
        (row) => row.pattern === pattern,
      )!;
    const done = await of(ann);
    assert.deepEqual([done.levels, done.solved.length], [10, 10]);
    // A slower replay leaves the best score and stars.
    const again = await r.start(ann, stage(1), now);
    const steps = answerOf(puzzleOf(r, again.id));
    await r.play(ann, { id: again.id, steps }, now + 280_000);
    assert.deepEqual((await of(ann)).best, done.best);
    assert.deepEqual((await of(bob)).solved, []);
  }
});

void test('a stage left with parked work goes on with its mistakes, and moves to the account that signs in', async () => {
  const r = room(ALL_ON);
  const wanted: PuzzleSource = {
    source: 'campaign',
    pattern: 'seal',
    stage: 1,
  };
  const { id } = await r.start(guest, wanted, 0);
  const puzzle = puzzleOf(r, id);
  const steps = answerOf({ ...puzzle, answer: puzzle.answer.slice(0, 1) });
  await r.play(guest, { id, steps: [...steps, 'wl', UNDO], run: false }, 1000);
  await claimAttempts(r.db, 'ann', 'browser');
  const again = await r.start(ann, wanted, 2000);
  assert.deepEqual([again.id, again.checks, again.stage], [id, 1, 1]);
  const { campaign } = await r.shelf(ann, 3000);
  const row = campaign.find(({ pattern }) => pattern === 'seal')!;
  assert.deepEqual(row.unfinished, [{ stage: 1, active: 1000 }]);
});
