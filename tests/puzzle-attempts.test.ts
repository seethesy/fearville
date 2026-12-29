import test from 'node:test';
import assert from 'node:assert/strict';
import {
  claimAttempts,
  playAttempt,
  reopenAttempt,
  startAttempt,
  type AttemptWord,
  type Owner,
} from '../lib/puzzles/attempts.ts';
import {
  challengedFriends,
  sendChallenges,
  waitingChallenges,
  dismissChallenge,
} from '../lib/puzzles/challenges.ts';
import { campaignPuzzle } from '../lib/puzzles/campaign.ts';
import { sourceFrom, wordFrom } from '../lib/puzzles/request.ts';
import { MOST_SAVED, savePuzzle, unsavePuzzle } from '../lib/puzzles/saves.ts';
import { ranks } from '../lib/puzzles/ranks.ts';
import { puzzleShelf } from '../lib/puzzles/shelf.ts';
import type { PuzzleSource } from '../lib/puzzles/types.ts';
import { DEFAULT_GENERATION } from '../lib/rite/generation-settings.ts';
import type { StandalonePuzzle } from '../lib/rite/puzzle.ts';
import { pruneExpired } from '../lib/runtime/expiry.ts';
import { answerSteps } from './puzzle-solving.ts';
import { migratedD1 } from './sqlite-d1.ts';

const switchedOff = (...off: string[]) => ({
  off,
  maintenance: null,
  builds: {},
});
const DAY = 24 * 60 * 60 * 1000;
const guest: Owner = { account: null, guest: 'browser' };
const ann: Owner = { account: 'ann', guest: null };
const bob: Owner = { account: 'bob', guest: null };
const free: PuzzleSource = {
  source: 'free',
  pattern: 'board',
  level: 1,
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
  return {
    db,
    sqlite,
    stored,
    solution: (id: string) =>
      answerSteps(JSON.parse(stored(id)!.puzzle) as StandalonePuzzle),
    start: (
      owner: Owner,
      wanted: PuzzleSource,
      now: number,
      holder = 'page',
      flags: Parameters<typeof startAttempt>[3]['flags'] = null,
    ) =>
      startAttempt(db, owner, wanted, {
        holder,
        flags,
        generation: async () => ({ revision: 0, settings: DEFAULT_GENERATION }),
        now,
      }),
    play: (
      owner: Owner,
      word: Partial<AttemptWord> & { id: string },
      now: number,
    ) =>
      playAttempt(
        db,
        owner,
        { holder: 'page', from: 0, steps: [], ...word },
        now,
      ),
    shelf: (owner: Owner, now: number, browser: string | null = null) =>
      puzzleShelf(db, owner, { guest: browser, flags: null, now }),
  };
}

void test('a finished attempt is stored with its time, moves and checks', async () => {
  const r = room();
  const wanted: PuzzleSource = { ...free, pattern: 'grid', level: 2 };
  const { id } = await r.start(ann, wanted, 1000);
  const [place, check] = r.solution(id);
  const empty = '=----------';
  let state = await r.play(ann, { id, steps: [empty, check] }, 5000);
  assert.deepEqual(state, {
    seq: 2,
    moves: 1,
    checks: 1,
    active: 4000,
    running: true,
    solved: false,
  });
  await r.play(ann, { id, from: 2, run: false }, 7000);
  await r.play(ann, { id, from: 2, run: true }, 60_000);
  state = await r.play(ann, { id, from: 2, steps: [place, check] }, 64_000);
  assert.deepEqual(state, {
    replayed: false,
    score: {
      time: 29083,
      effort: 40000,
      modifier: 1.5,
      total: 103625,
      stars: 3,
    },
    seq: 4,
    moves: 2,
    checks: 2,
    active: 10_000,
    running: false,
    solved: true,
  });
  const row = r.stored(id)!;
  assert.equal(row.solved, 64_000);
  assert.equal(row.active, 10_000);
  assert.equal(row.expires, null, 'an account keeps it');
  // A late or repeated word changes nothing.
  assert.deepEqual(await r.play(ann, { id, run: true }, 99_000), state);
});

void test('a request counts once however often it arrives', async () => {
  const r = room();
  const { id } = await r.start(guest, { ...free, level: 3 }, 0);
  const [a, b, c] = r.solution(id);
  await r.play(guest, { id, steps: [a, b] }, 1000);
  const again = await r.play(guest, { id, steps: [a, b, c] }, 2000);
  assert.deepEqual([again.seq, again.moves], [3, 3]);
  // The page may not skip ahead of what the server has.
  await assert.rejects(r.play(guest, { id, from: 9, steps: [a] }, 3000), {
    code: 'ATTEMPT_STEP',
  });
});

void test('a made-up solve is refused', async () => {
  const r = room();
  const { id } = await r.start(ann, { ...free, level: 3 }, 0);
  const steps = r.solution(id);
  const refused = { code: 'ATTEMPT_STEP', status: 400 };
  await assert.rejects(
    r.play(ann, { id, steps: steps.toReversed() }, 1000),
    refused,
  );
  // One wrong step refuses the whole request.
  await assert.rejects(
    r.play(ann, { id, steps: [steps[0], 'b1:9'] }, 1000),
    refused,
  );
  assert.equal(r.stored(id)!.seq, 0);
  for (const other of [bob, guest, { account: null, guest: null }])
    await assert.rejects(r.play(other, { id, steps }, 1000), {
      code: 'ATTEMPT_GONE',
      status: 404,
    });
  await r.play(ann, { id, run: false }, 2000);
  await assert.rejects(r.play(ann, { id, steps }, 3000), refused);
  const riddles = await r.start(ann, { ...free, pattern: 'grid', level: 2 }, 0);
  const wrong = await r.play(
    ann,
    { id: riddles.id, steps: ['=0011223344', 'c'] },
    1000,
  );
  assert.deepEqual([wrong.checks, wrong.solved], [1, false]);
});

void test('what a browser receives has neither the answer nor the fewest moves', async () => {
  const r = room();
  for (const pattern of ['board', 'lab', 'grid', 'ritual'] as const) {
    const attempt = await r.start(
      guest,
      { ...free, pattern, level: 2 },
      0,
      'page',
      switchedOff(),
    );
    const puzzle = JSON.parse(r.stored(attempt.id)!.puzzle) as StandalonePuzzle;
    const text = JSON.stringify(attempt);
    assert.doesNotMatch(text, /"(par|solution|target|decoys|logic|facts)"/);
    for (const secret of [puzzle.grid?.solution, puzzle.ritual?.target])
      if (secret) assert.ok(!text.includes(JSON.stringify(secret)));
  }
});

void test('a puzzle left unfinished opens again as it was, its clock stopped', async () => {
  const r = room();
  const { id, puzzle } = await r.start(ann, { ...free, level: 3 }, 0);
  const [a, b] = r.solution(id);
  await r.play(
    ann,
    { id, steps: [a, b], notes: { marked: ['x'] }, run: false, leave: true },
    4000,
  );
  const back = await r.start(ann, { ...free, level: 3 }, 9000, 'phone');
  assert.equal(back.id, id);
  assert.deepEqual(back.puzzle, puzzle);
  assert.deepEqual(back.steps, [a, b]);
  assert.deepEqual(back.notes, { marked: ['x'] });
  assert.deepEqual(
    [back.active, back.running, back.moves, back.seq],
    [4000, false, 2, 2],
  );
  // The page that opened it last carries on; the other one is told.
  await assert.rejects(r.play(ann, { id, from: 2, run: true }, 9500), {
    code: 'ATTEMPT_ELSEWHERE',
    status: 409,
  });
  await r.play(ann, { id, holder: 'phone', from: 2, run: true }, 10_000);
  // The phone vanishes: at most half a minute of the silence counts.
  const again = await reopenAttempt(r.db, ann, id, 'page', 3_600_000);
  assert.deepEqual([again.active, again.running], [34_000, false]);
  await assert.rejects(reopenAttempt(r.db, bob, id, 'page', 0), {
    code: 'ATTEMPT_GONE',
  });
});

void test('one unfinished puzzle is kept for each game', async () => {
  const r = room();
  const seeds = (now: number) =>
    r
      .shelf(ann, now)
      .then((s) => s.unfinished.map((row) => `${row.pattern} ${row.seed}`));
  const first = await r.start(ann, free, 0);
  await r.play(ann, { id: first.id, run: false, leave: true }, 10);
  const lab = await r.start(ann, { ...free, pattern: 'lab' }, 20);
  await r.play(ann, { id: lab.id }, 25);
  assert.deepEqual((await seeds(30)).sort(), ['board one', 'lab one']);
  // A new one replaces it only by being left unfinished too.
  const second = await r.start(ann, { ...free, seed: 'two' }, 40);
  await r.play(ann, { id: second.id, steps: r.solution(second.id) }, 50);
  assert.deepEqual((await seeds(60)).sort(), ['board one', 'lab one']);
  const third = await r.start(ann, { ...free, seed: 'three' }, 70);
  await r.play(ann, { id: third.id, run: false, leave: true }, 80);
  assert.equal(r.stored(first.id), undefined);
  assert.deepEqual((await seeds(90)).sort(), ['board three', 'lab one']);
  assert.ok(r.stored(second.id), 'a solved one stays');
});

void test('a puzzle that never reached its page takes no other one’s place', async () => {
  const r = room();
  const played = await r.start(ann, free, 0);
  await r.play(
    ann,
    { id: played.id, steps: r.solution(played.id).slice(0, 1) },
    10,
  );
  await r.play(ann, { id: played.id, from: 1, run: false, leave: true }, 20);
  const lost = await r.start(ann, { ...free, seed: 'lost' }, 100);
  assert.deepEqual(
    (await r.shelf(ann, 200)).unfinished.map((row) => row.seed),
    ['one'],
  );
  const next = await r.start(ann, { ...free, seed: 'next' }, 60_000);
  assert.equal(r.stored(lost.id), undefined);
  assert.ok(r.stored(played.id));
  await r.play(ann, { id: next.id, run: false, leave: true }, 61_000);
  assert.equal(r.stored(played.id), undefined);
});

void test('a puzzle being played on another device stays when one is left here', async () => {
  const r = room();
  const phone = await r.start(ann, free, 0, 'phone');
  const here = await r.start(ann, { ...free, seed: 'two' }, 1000);
  await r.play(ann, { id: phone.id, holder: 'phone' }, 20_000);
  await r.play(ann, { id: here.id, run: false, leave: true }, 21_000);
  assert.ok(r.stored(phone.id));
  await r.play(
    ann,
    { id: phone.id, holder: 'phone', run: false, leave: true },
    40_000,
  );
  assert.ok(r.stored(phone.id));
  assert.equal(r.stored(here.id), undefined);
});

void test('a puzzle solved on one page is shown as solved by the other', async () => {
  const r = room();
  const { id } = await r.start(ann, { ...free, pattern: 'grid', level: 2 }, 0);
  await reopenAttempt(r.db, ann, id, 'phone', 1000);
  await r.play(
    ann,
    { id, holder: 'phone', steps: r.solution(id), run: true },
    2000,
  );
  await assert.rejects(r.play(ann, { id, run: true }, 3000), {
    code: 'ATTEMPT_ELSEWHERE',
  });
  const back = await reopenAttempt(r.db, ann, id, 'page', 4000);
  assert.deepEqual([back.solved, back.running], [true, false]);
});

void test('unfinished attempts go after 30 days, solved ones stay with the account', async () => {
  const r = room();
  const left = await r.start(ann, free, 0);
  const solved = await r.start(ann, { ...free, seed: 'two' }, 0);
  await r.play(ann, { id: solved.id, steps: r.solution(solved.id) }, 10);
  const visitor = await r.start(guest, { ...free, seed: 'two' }, 0);
  await r.play(guest, { id: visitor.id, steps: r.solution(visitor.id) }, 10);
  assert.deepEqual((await r.shelf(ann, 30 * DAY)).unfinished, []);
  await assert.rejects(r.play(ann, { id: left.id }, 30 * DAY), {
    code: 'ATTEMPT_GONE',
  });
  await pruneExpired(r.db, 30 * DAY);
  assert.equal(r.stored(left.id), undefined);
  assert.ok(r.stored(solved.id) && r.stored(visitor.id));
  await pruneExpired(r.db, 366 * DAY);
  assert.ok(r.stored(solved.id));
  assert.equal(r.stored(visitor.id), undefined);
});

void test('campaign levels open in order, in one account wherever it plays', async () => {
  const r = room();
  const level = (stage: number): PuzzleSource => ({
    source: 'campaign',
    pattern: 'board',
    stage,
  });
  await assert.rejects(r.start(guest, level(2), 0), /Solve the level before/);
  await assert.rejects(r.start(guest, level(0), 0), /no such level/);
  const one = await r.start(guest, level(1), 0);
  assert.equal(one.stage, 1);
  assert.deepEqual(
    one.puzzle.board?.blocks,
    campaignPuzzle('board', 1).board?.blocks,
  );
  await r.play(guest, { id: one.id, steps: r.solution(one.id) }, 3000);
  const two = await r.start(guest, level(2), 4000);
  await r.play(guest, { id: two.id, run: false, leave: true }, 6000);
  const progress = async (owner: Owner, browser: string | null = null) => {
    const shelf = await r.shelf(owner, 7000, browser);
    return { ...shelf.campaign[0], unclaimed: shelf.unclaimed };
  };
  const reached = {
    best: {
      1: { time: 29700, effort: 50000, modifier: 1, stars: 3, total: 79700 },
    },
    pattern: 'board',
    levels: 10,
    solved: [1],
    unfinished: [{ stage: 2, active: 2000 }],
    unclaimed: false,
  };
  assert.deepEqual(await progress(guest), reached);
  // Signing in on that browser moves it to the account.
  assert.equal((await progress(ann, 'browser')).unclaimed, true);
  await claimAttempts(r.db, 'ann', 'browser');
  assert.deepEqual(await progress(ann, 'browser'), reached);
  assert.deepEqual((await progress(guest)).solved, []);
  assert.equal(r.stored(one.id)!.expires, null);
  // A solved level can be played again, and nothing is lost by leaving it.
  const again = await r.start(ann, level(1), 8000);
  assert.notEqual(again.id, one.id);
  assert.equal(r.stored(again.id)!.replay, 1);
  assert.deepEqual((await progress(ann)).solved, [1]);
});

void test('saved puzzles belong to their account, once each and up to a limit', async () => {
  const r = room();
  const played = await r.start(ann, free, 0);
  await savePuzzle(r.db, 'ann', played.id, 1);
  await savePuzzle(r.db, 'ann', played.id, 2);
  await assert.rejects(savePuzzle(r.db, 'bob', played.id, 3), { status: 404 });
  const [kept, ...more] = (await r.shelf(ann, 4)).saved;
  assert.deepEqual(more, []);
  assert.deepEqual(
    [kept.pattern, kept.level, kept.solved, kept.available],
    ['board', 1, false, true],
  );
  await assert.rejects(r.start(bob, { source: 'saved', save: kept.id }, 5), {
    status: 404,
  });
  const again = await r.start(ann, { source: 'saved', save: kept.id }, 6);
  assert.deepEqual([again.saved, again.save], [true, kept.id]);
  assert.deepEqual(again.puzzle, played.puzzle);
  assert.equal(r.stored(again.id)!.replay, 1);
  await r.play(ann, { id: again.id, steps: r.solution(again.id) }, 7);
  assert.equal((await r.shelf(ann, 8)).saved[0].solved, true);

  const insert = r.sqlite.prepare(
    "INSERT INTO puzzle_saves SELECT 'copy-'||?1,account,pattern,level,seed,revision,'key-'||?1,puzzle,0 FROM puzzle_saves WHERE id=?2",
  );
  for (let i = 1; i < MOST_SAVED; i++) insert.run(i, kept.id);
  const other = await r.start(ann, { ...free, seed: 'other' }, 9);
  await assert.rejects(savePuzzle(r.db, 'ann', other.id, 10), {
    code: 'SAVES_FULL',
    message: /100 saved puzzles/,
  });
  // Let go of and saved again, it is the saved puzzle it was.
  await unsavePuzzle(r.db, 'ann', { save: kept.id });
  await savePuzzle(r.db, 'ann', played.id, 10);
  assert.ok((await r.shelf(ann, 11)).saved.some(({ id }) => id === kept.id));
  // One already kept is no trouble at the limit.
  await savePuzzle(r.db, 'ann', played.id, 11);
  await unsavePuzzle(r.db, 'bob', { save: kept.id });
  assert.equal((await r.shelf(ann, 12)).saved.length, MOST_SAVED);
  await unsavePuzzle(r.db, 'ann', { attempt: played.id });
  await savePuzzle(r.db, 'ann', other.id, 13);
  assert.equal(
    (await r.start(ann, { ...free, seed: 'other' }, 14)).saved,
    true,
  );
});

void test('a game that is off opens nothing and keeps what was left', async () => {
  const r = room();
  const { id } = await r.start(ann, free, 0);
  await savePuzzle(r.db, 'ann', id, 1);
  const off = switchedOff('rite.board');
  const shelf = await puzzleShelf(r.db, ann, {
    guest: null,
    flags: off,
    now: 2,
  });
  assert.deepEqual(shelf.unfinished, []);
  assert.deepEqual(
    shelf.campaign.map((game) => game.pattern),
    ['grid', 'lab'],
  );
  assert.equal(shelf.saved[0].available, false);
  await assert.rejects(r.start(ann, free, 3, 'page', off), /not available/);
  // The page that is already playing may finish.
  const state = await r.play(ann, { id, steps: r.solution(id) }, 4);
  assert.equal(state.solved, true);
});

void test('deleting an account deletes its attempts and saved puzzles', async () => {
  const r = room();
  const { id } = await r.start(ann, free, 0);
  await savePuzzle(r.db, 'ann', id, 1);
  await r.start(bob, free, 0);
  r.sqlite.prepare("DELETE FROM accounts WHERE id='ann'").run();
  const left = (table: string) =>
    r.sqlite.prepare(`SELECT account FROM ${table}`).all().length;
  assert.deepEqual([left('puzzle_attempts'), left('puzzle_saves')], [1, 0]);
});

void test('a request says what it means or is refused', () => {
  const word = { id: 'a-1', holder: 'h', from: 0, steps: ['u'] };
  assert.deepEqual(wordFrom({ ...word, notes: { marked: ['q'], more: 1 } }), {
    ...word,
    notes: { marked: ['q'] },
    run: undefined,
    leave: undefined,
    idle: undefined,
  });
  for (const change of [
    { id: 7 },
    { holder: '' },
    { from: -1 },
    { steps: 'u' },
    { steps: ['b1:2 r'] },
    { steps: Array(301).fill('u') },
    { run: 'yes' },
    { idle: -5 },
    { notes: { marked: 'q' } },
    { notes: { marked: [], squares: ['l1c1'] } },
    { notes: { marked: [], squares: Array(101).fill('l1c1x') } },
  ])
    assert.throws(() => wordFrom({ ...word, ...change }), /not valid/);
  assert.deepEqual(sourceFrom({ source: 'free', pattern: 'lab', level: 3 }), {
    source: 'free',
    pattern: 'lab',
    level: 3,
  });
  assert.deepEqual(
    sourceFrom({ source: 'table', pattern: 'lab', level: 3, seed: 'x' }),
    { source: 'table', pattern: 'lab', level: 3 },
  );
  assert.deepEqual(
    sourceFrom({ source: 'campaign', pattern: 'lab', stage: 2, seed: 'x' }),
    { source: 'campaign', pattern: 'lab', stage: 2 },
  );
  for (const body of [
    {},
    { source: 'free', pattern: 'lab', level: 11 },
    { source: 'campaign', pattern: 'constructor', stage: 1 },
    { source: 'table', pattern: 'constructor', level: 1 },
    { source: 'table', pattern: 'lab', level: 11 },
    { source: 'saved', save: "'" },
  ])
    assert.throws(() => sourceFrom(body), { status: 400 });
});

void test('a new case is one of today’s, and a link opens the kind it names', async () => {
  const r = room();
  const grid = { source: 'free', pattern: 'grid', level: 1 } as const;
  const fresh = await r.start(ann, grid, 0);
  assert.equal(fresh.edition, 2);
  const { scope } = fresh.puzzle.grid!;
  assert.equal(scope?.suspects.length, 3);
  assert.ok(!JSON.stringify(fresh).includes('solution'));
  await r.play(ann, { id: fresh.id, run: true }, 1);
  const [left] = (await r.shelf(ann, 2)).unfinished;
  assert.equal(left.edition, 2);
  // The same seed is another case in a link without the edition.
  const { seed, revision } = fresh;
  const old = await r.start(bob, { ...grid, seed, revision }, 3);
  assert.equal(old.edition, undefined);
  assert.equal(old.puzzle.grid!.scope, undefined);
  const again = await r.start(ann, { source: 'free', ...left }, 4);
  assert.equal(again.id, fresh.id);
  const other = await r.start(ann, { ...grid, seed, revision }, 5);
  assert.notEqual(other.id, fresh.id);
});

void test('a slower campaign replay keeps the best result, including after sign-in', async () => {
  const r = room();
  const wanted = { source: 'campaign', pattern: 'board', stage: 1 } as const;
  const first = await r.start(guest, wanted, 0);
  const result = await r.play(
    guest,
    { id: first.id, steps: r.solution(first.id) },
    1000,
  );
  await claimAttempts(r.db, 'ann', 'browser');
  const again = await r.start(ann, wanted, 2000);
  const slower = await r.play(
    ann,
    { id: again.id, steps: r.solution(again.id) },
    202000,
  );
  assert.ok(slower.score!.total < result.score!.total);
  assert.deepEqual(
    (await r.shelf(ann, 203000)).campaign[0].best?.[1],
    result.score,
  );
  const practice = await r.start(
    bob,
    {
      source: 'free',
      pattern: 'board',
      level: 1,
      practice: true,
      seed: first.seed,
      revision: first.revision,
    },
    203000,
  );
  assert.deepEqual(practice.puzzle, first.puzzle);
  await r.play(
    bob,
    { id: practice.id, steps: r.solution(practice.id) },
    204000,
  );
  assert.deepEqual((await r.shelf(bob, 205000)).results, []);
});

void test('friends challenge the same board once and blocks hide both scores', async () => {
  const r = room();
  const first = await r.start(ann, free, 0);
  const send = () => sendChallenges(r.db, 'ann', first.id, ['bob'], 2000);
  r.sqlite.exec("INSERT INTO friendships VALUES ('ann','bob','accepted',0,0)");
  await assert.rejects(send);
  const result = await r.play(
    ann,
    { id: first.id, steps: r.solution(first.id) },
    1000,
  );
  await assert.rejects(
    sendChallenges(r.db, 'ann', first.id, ['stranger'], 2000),
  );
  const told = (who: string) => challengedFriends(r.db, who, first.id);
  assert.deepEqual(await told('ann'), []);
  await send();
  await send();
  assert.deepEqual(await told('ann'), ['bob']);
  assert.deepEqual(await told('bob'), [], 'only the sender is told');
  const rows = (await r.shelf(bob, 3000)).challenges!;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].target, result.score?.total);
  assert.doesNotMatch(
    JSON.stringify(rows),
    /"(par|solution|targetMoves|puzzle)"/,
  );
  const wanted = { source: 'challenge', challenge: rows[0].id } as const;
  await assert.rejects(r.start(ann, wanted, 3500));
  assert.equal((await waitingChallenges(r.db, 'bob', 3000))?.n, 1);
  const second = await r.start(bob, wanted, 4000);
  assert.deepEqual(second.puzzle, first.puzzle);
  const answer = await r.play(
    bob,
    { id: second.id, steps: r.solution(second.id) },
    6500,
  );
  for (const who of [ann, bob])
    assert.equal(
      (await r.shelf(who, 6700)).challenges?.[0].result,
      answer.score?.total,
    );
  assert.equal((await waitingChallenges(r.db, 'bob', 7000))?.n, 0);
  r.sqlite.exec("INSERT INTO friendships VALUES ('bob','ann','blocked',0,0)");
  await assert.rejects(send);
  for (const who of [ann, bob])
    assert.deepEqual((await r.shelf(who, 8000)).challenges, []);
  r.sqlite.exec("DELETE FROM accounts WHERE id='bob'");
  assert.equal(
    r.sqlite.prepare('SELECT * FROM puzzle_challenges').get(),
    undefined,
  );
});
void test('dismissal and expiry close a challenge', async () => {
  const r = room();
  r.sqlite.exec("INSERT INTO friendships VALUES ('bob','ann','accepted',0,0)");
  const { id } = await r.start(ann, free, 0);
  await r.play(ann, { id, steps: r.solution(id) }, 1000);
  await sendChallenges(r.db, 'ann', id, ['bob'], 2000);
  const [row] = (await r.shelf(bob, 3000)).challenges!;
  assert.deepEqual((await r.shelf(bob, 31 * DAY)).challenges, []);
  await dismissChallenge(r.db, 'bob', row.id, 4000);
  await assert.rejects(
    r.start(bob, { source: 'challenge', challenge: row.id }, 5000),
  );
});

void test('a connected solve cannot report its own elapsed time or revise a stored result', async () => {
  const r = room();
  for (const level of [1, 2] as const) {
    const { id } = await r.start(ann, { ...free, level }, 0);
    const word = { id, steps: r.solution(id), idle: 10000 };
    const answer = await r.play(ann, word, 10000);
    assert.equal(answer.score?.time, level === 1 ? 29000 : 29083);
    assert.equal(answer.score?.duration ?? answer.active, 10000);
    assert.deepEqual(await r.play(ann, word, 30000), answer);
    const replay = await r.start(ann, { ...free, level }, 31000);
    assert.equal(
      (await r.play(ann, { id: replay.id, steps: r.solution(id) }, 32000))
        .replayed,
      true,
    );
  }
  const results = (await r.shelf(ann, 33000)).results!;
  assert.deepEqual(
    results.map((r) => [r.level, r.played, r.fastest, r.meanTime]),
    [
      [1, 1, 10000, 10000],
      [2, 1, 10000, 10000],
    ],
  );
  assert.deepEqual((await r.shelf(bob, 34000)).results, []);
});

void test('a saved campaign stays out of challenges and replay survives removal', async () => {
  const r = room();
  r.sqlite.exec("INSERT INTO friendships VALUES ('ann','bob','accepted',0,0)");
  const first = await r.start(
    ann,
    { source: 'campaign', pattern: 'board', stage: 1 },
    0,
  );
  await savePuzzle(r.db, 'ann', first.id, 10);
  const save = (await r.shelf(ann, 20)).saved[0].id;
  const saved = await r.start(ann, { source: 'saved', save }, 30);
  assert.ok(saved.practice);
  await r.play(ann, { id: saved.id, steps: r.solution(saved.id) }, 500);
  await assert.rejects(sendChallenges(r.db, 'ann', saved.id, ['bob'], 600));
  await unsavePuzzle(r.db, 'ann', { save });
  const replay = await r.start(ann, { ...free, replayOf: saved.id }, 700);
  assert.deepEqual(replay.puzzle, first.puzzle);
  assert.equal(replay.active, 0);
  await assert.rejects(r.start(bob, { ...free, replayOf: saved.id }, 800));
});

void test('reported offline pauses never reduce competitive time or points lost', async () => {
  const r = room();
  const { id } = await r.start(ann, free, 0);
  await r.play(ann, { id, run: false, idle: 5000 }, 5000);
  await r.play(ann, { id, run: true }, 25000);
  const result = await r.play(
    ann,
    { id, idle: 60000, steps: r.solution(id) },
    85000,
  );
  assert.equal(result.score?.time, 23500);
  assert.equal(result.score?.duration, 65000);
  const [stats] = (await r.shelf(ann, 90000)).results!;
  assert.equal(stats.fastest, 65000);
});

const atTable = (
  pattern: 'board' | 'lab' | 'grid',
  level: 1 | 2 | 3 = 1,
): PuzzleSource => ({ source: 'table', pattern, level });

void test('a table keeps an unfinished board for each game and level', async () => {
  const r = room();
  for (const owner of [guest, ann]) {
    const board = await r.start(owner, atTable('board', 3), 0);
    const [a, b] = r.solution(board.id);
    await r.play(owner, { id: board.id, steps: [a, b], leave: true }, 10);
    const grid = await r.start(owner, atTable('grid'), 20);
    await r.play(owner, { id: grid.id, notes: { marked: ['x'] } }, 30);
    // Looking at another level loses neither.
    assert.notEqual(
      (await r.start(owner, atTable('board', 2), 40)).id,
      board.id,
    );
    const back = await r.start(owner, atTable('board', 3), 50, 'reloaded');
    assert.deepEqual([back.id, back.steps], [board.id, [a, b]]);
    const notes = await r.start(owner, atTable('grid'), 60);
    assert.deepEqual([notes.id, notes.notes], [grid.id, { marked: ['x'] }]);
    // A solved one makes room for the next.
    await r.play(
      owner,
      { id: grid.id, steps: r.solution(grid.id), run: true },
      70,
    );
    assert.notEqual((await r.start(owner, atTable('grid'), 80)).id, grid.id);
  }
});

void test('ten table puzzles change no rank, result, campaign, saved or unfinished puzzle', async () => {
  const r = room();
  r.sqlite.exec("INSERT INTO friendships VALUES ('ann','bob','accepted',0,0)");
  const first = await r.start(ann, free, 0);
  await savePuzzle(r.db, 'ann', first.id, 5);
  await r.play(ann, { id: first.id, steps: r.solution(first.id) }, 1000);
  const left = await r.start(ann, { ...free, seed: 'left' }, 1100);
  await r.play(ann, { id: left.id, run: false, leave: true }, 1200);
  const board = async (metric: string) =>
    ranks(
      r.db,
      'ann',
      new URLSearchParams({ pattern: 'board', level: '0', page: '0', metric }),
    );
  const seen = async () => ({
    shelf: await r.shelf(ann, 90_000),
    ranks: await Promise.all(['best', 'fastest'].map(board)),
  });
  const before = await seen();
  let last = '';
  for (let i = 0; i < 10; i++) {
    const pattern = (['board', 'lab', 'grid'] as const)[i % 3];
    const { id } = await r.start(ann, atTable(pattern), 2000 + i);
    const state = await r.play(ann, { id, steps: r.solution(id) }, 3000 + i);
    assert.deepEqual([state.solved, state.score], [true, undefined]);
    assert.deepEqual(
      [r.stored(id)!.score, r.stored(id)!.total, r.stored(id)!.guest_solve],
      [null, null, null],
    );
    last = id;
  }
  const open = await r.start(ann, atTable('lab'), 4000);
  await r.play(ann, { id: open.id, run: false, leave: true }, 4100);
  assert.deepEqual(await seen(), before);
  await assert.rejects(sendChallenges(r.db, 'ann', last, ['bob'], 5000));
});

void test('solving a saved puzzle’s board at a table does not mark it solved', async () => {
  const r = room();
  const played = await r.start(ann, free, 0);
  await savePuzzle(r.db, 'ann', played.id, 1);
  const { id } = await r.start(ann, atTable('board'), 2);
  r.sqlite
    .prepare(
      'UPDATE puzzle_attempts SET puzzle=(SELECT puzzle FROM puzzle_attempts WHERE id=?1),board_key=(SELECT board_key FROM puzzle_attempts WHERE id=?1) WHERE id=?2',
    )
    .run(played.id, id);
  await r.play(ann, { id, steps: r.solution(id) }, 3);
  assert.equal((await r.shelf(ann, 4)).saved[0].solved, false);
});

void test('a board first solved at a table is a replay in the Puzzle Room, also after sign-in', async () => {
  const r = room();
  const again = async (owner: Owner, id: string, now: number) => {
    const { seed, revision, level } = r.stored(id)! as unknown as {
      seed: string;
      revision: number;
      level: 1;
    };
    const opened = await r.start(
      owner,
      { ...free, seed, revision, level },
      now,
    );
    assert.equal(r.stored(opened.id)!.board_key, r.stored(id)!.board_key);
    return r.play(
      owner,
      { id: opened.id, steps: r.solution(opened.id) },
      now + 1000,
    );
  };
  const mine = await r.start(ann, atTable('board'), 0);
  await r.play(ann, { id: mine.id, steps: r.solution(mine.id) }, 1000);
  assert.equal((await again(ann, mine.id, 2000)).replayed, true);
  assert.deepEqual((await r.shelf(ann, 9000)).results, []);

  const theirs = await r.start(guest, atTable('board', 2), 10_000);
  await r.play(guest, { id: theirs.id, steps: r.solution(theirs.id) }, 11_000);
  assert.equal((await again(guest, theirs.id, 12_000)).replayed, true);
  await claimAttempts(r.db, 'bob', 'browser');
  assert.equal((await again(bob, theirs.id, 20_000)).replayed, true);
  assert.deepEqual((await r.shelf(bob, 30_000)).results, []);
});
