import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  claimAttempts,
  concedeAttempt,
  reopenAttempt,
  type Owner,
} from '../lib/puzzles/attempts.ts';
import { sendChallenges } from '../lib/puzzles/challenges.ts';
import type { SpellPuzzle } from '../lib/puzzles/room-deals.ts';
import { replay, takeStep } from '../lib/puzzles/run.ts';
import { savePuzzle } from '../lib/puzzles/saves.ts';
import { setOf } from '../lib/puzzles/spell/board.ts';
import { digestOf, sha256 } from '../lib/puzzles/spell/digest.ts';
import {
  castSpell,
  MOST_AGAIN,
  startSpell,
  type SpellView,
} from '../lib/puzzles/spell/play.ts';
import type { AttemptView, PuzzleSource } from '../lib/puzzles/types.ts';
import { ALL_ON, ann, bob, DAY, guest, room } from './attempts-room.ts';

const free = {
  source: 'free',
  pattern: 'spell',
  level: 1,
  seed: 'raven.1',
} as const satisfies PuzzleSource;
/** The next puzzle of the player's own. */
const next: PuzzleSource = { source: 'free', pattern: 'spell', level: 1 };
type Room = ReturnType<typeof room>;
const puzzleOf = (r: Room, id: string) =>
  JSON.parse(r.stored(id)!.puzzle) as SpellPuzzle;
const viewOf = (attempt: AttemptView) => attempt.puzzle.spell!;
/** Every word an answer names, in capitals or not, on its own. */
const names = (sent: unknown, words: readonly string[]) => {
  const said = new Set(
    JSON.stringify(sent)
      .toLowerCase()
      .match(/[a-z]+/g),
  );
  return words.filter((word) => said.has(word));
};

void test('the digest is SHA-256, and another attempt’s is another', () => {
  for (const text of ['', 'candle', 'a'.repeat(55), 'a'.repeat(64)])
    assert.equal(
      sha256(text),
      createHash('sha256').update(text).digest('hex'),
      text,
    );
  assert.equal(digestOf('one', 'candle').length, 16);
  assert.notEqual(digestOf('one', 'candle'), digestOf('two', 'candle'));
});

void test('a word is right, extra, placed already or wrong, and stays so after a reload and on another device', async () => {
  const r = room(ALL_ON);
  const opened = await r.start(ann, free, 0);
  const { id } = opened;
  const { answer, board } = puzzleOf(r, id);
  const [word, other] = answer.words;
  const [extra] = answer.extras;
  let play = startSpell(viewOf(opened));
  const cast = (word: string) => {
    const result = castSpell(viewOf(opened), play, word);
    if (result.outcome !== 'wrong') play = result.play;
    return result.outcome;
  };
  assert.deepEqual([word, word, word].map(cast), ['right', 'again', 'again']);
  assert.deepEqual([extra, extra].map(cast), ['extra', 'wrong']);
  assert.deepEqual(['zz', 'zzz', board.letters.slice(0, 2), ''].map(cast), [
    'wrong',
    'wrong',
    'wrong',
    'wrong',
  ]);
  assert.deepEqual(play.again, { [word]: 2 });
  const steps = [word, word, word, extra];
  const state = await r.play(ann, { id, steps }, 5000);
  assert.deepEqual([state.moves, state.checks, state.solved], [1, 1, false]);
  for (const holder of ['page', 'phone']) {
    const back = await reopenAttempt(r.db, ann, id, holder, 6000);
    assert.deepEqual(
      [back.steps, back.moves, back.checks],
      [steps, 1, 1],
      holder,
    );
    const run = replay(back.puzzle, back.steps, back)!;
    assert.deepEqual(run.position.spell, play);
    assert.ok(takeStep(back.puzzle, run, other));
    // A known extra word is wrong now, and takes no step.
    assert.equal(takeStep(back.puzzle, run, extra), null);
  }
});

void test('no answer names a word that is not found, before it is conceded', async () => {
  const r = room(ALL_ON);
  const opened = await r.start(ann, { ...free, level: 7 }, 0);
  const { id } = opened;
  const { words, extras } = puzzleOf(r, id).answer;
  // “one” and the like stand in the verse as they do in any text.
  const plain = new Set(
    viewOf(opened)
      .verse.flat()
      .join(' ')
      .toLowerCase()
      .match(/[a-z]+/g),
  );
  const secret = [...words, ...extras].filter((word) => !plain.has(word));
  assert.ok(secret.length > words.length);
  assert.deepEqual(names(opened, secret), []);
  assert.doesNotMatch(JSON.stringify(opened), /"answer"/);
  // Not even which slot shares a word's letters: the board is what is shown.
  assert.equal(viewOf(opened).given.length, 1);
  const [found, ...left] = words;
  const state = await r.play(ann, { id, steps: [found] }, 1000);
  const unseen = secret.filter((word) => word !== found);
  assert.deepEqual(names(state, unseen), []);
  await savePuzzle(r.db, 'ann', id, 1000);
  assert.deepEqual(names(await r.shelf(ann, 2000), unseen), []);
  const back = await reopenAttempt(r.db, ann, id, 'page', 3000);
  assert.deepEqual(names(back, unseen), []);
  // Its digests are of no use in another attempt, not even of the same board.
  const { save } = await r.start(
    ann,
    { source: 'saved', save: (await r.shelf(ann, 2000)).saved[0].id },
    4000,
  );
  assert.ok(save);
  const theirs = await r.start(bob, { ...free, level: 7 }, 4000);
  assert.deepEqual(puzzleOf(r, theirs.id).answer.words, words);
  assert.equal(
    viewOf(theirs).words.some((digest) =>
      viewOf(opened).words.includes(digest),
    ),
    false,
  );
  // Then the answer names the hidden words, and still not the extra ones.
  await r.play(ann, { id, run: true }, 5000);
  const said = await concedeAttempt(r.db, ann, { id, holder: 'page' }, 6000);
  assert.deepEqual(said.answer!.solution, left);
  assert.deepEqual(
    names(
      said,
      extras.filter((word) => !plain.has(word)),
    ),
    [],
  );
});

void test('a forged, repeated or useless cast is refused and changes nothing', async () => {
  const r = room(ALL_ON);
  const { id } = await r.start(ann, free, 0);
  const { words, extras } = puzzleOf(r, id).answer;
  await r.play(ann, { id, steps: [words[0], extras[0]] }, 1000);
  const before = r.stored(id);
  for (const step of [
    'zzzzz',
    'u',
    'r',
    'c',
    words[1].toUpperCase(),
    extras[0],
    `${words[1]}:0`,
  ])
    await assert.rejects(
      r.play(ann, { id, from: 2, steps: [step] }, 2000),
      { status: 400, code: 'ATTEMPT_STEP' },
      step,
    );
  assert.deepEqual(r.stored(id), before);
  // The same request twice counts its words once.
  const twice = { id, from: 2, steps: [words[1], extras[1]] };
  const state = await r.play(ann, twice, 3000);
  assert.deepEqual([state.moves, state.checks], [2, 2]);
  const again = await r.play(ann, twice, 4000);
  assert.deepEqual([again.seq, again.moves, again.checks], [4, 2, 2]);
});

void test('a word is counted again only so often, and then takes no step', async () => {
  const r = room(ALL_ON);
  const { id } = await r.start(ann, free, 0);
  const [word] = puzzleOf(r, id).answer.words;
  const steps = Array.from({ length: MOST_AGAIN + 1 }, () => word);
  await r.play(ann, { id, steps }, 1000);
  await assert.rejects(
    r.play(ann, { id, from: steps.length, steps: [word] }, 2000),
    { code: 'ATTEMPT_STEP' },
  );
});

void test('words cast without a connection finish the puzzle once the server hears of them', async () => {
  const r = room(ALL_ON);
  const { id, puzzle } = await r.start(guest, free, 0);
  const { words, extras } = puzzleOf(r, id).answer;
  const steps = [words[2], extras[3], ...words.filter((_, i) => i !== 2)];
  // The page judges each of them alone.
  const run = replay(puzzle, steps, { moves: 0, checks: 0 });
  assert.equal(run?.solved, true);
  await r.play(guest, { id }, 10_000);
  const state = await r.play(guest, { id, steps }, 60_000);
  assert.equal(state.solved, true);
  assert.deepEqual([state.moves, state.checks], [words.length, 1]);
  assert.equal(state.active, 60_000);
});

void test('conceding shows what is missing: every word, some, or the last one', async () => {
  for (const found of [0, 2, 4]) {
    const r = room(ALL_ON);
    const { id } = await r.start(ann, free, 0);
    const { words } = puzzleOf(r, id).answer;
    const steps = words.slice(0, found);
    if (found) await r.play(ann, { id, steps }, 1000);
    const { state, answer } = await concedeAttempt(
      r.db,
      ann,
      { id, holder: 'page' },
      2000,
    );
    assert.deepEqual([state.conceded, state.solved], [true, false]);
    assert.deepEqual(answer, { steps, solution: words.slice(found) });
  }
});

void test('a player meets every set of letters once before one comes back, as a guest and then signed in', async () => {
  const r = room(ALL_ON);
  const lettersOf = (id: string) => setOf(puzzleOf(r, id).board);
  const met = () =>
    r.sqlite
      .prepare(
        'SELECT account,guest,level,letters,times,expires FROM spell_letters ORDER BY dealt,letters',
      )
      .all() as {
      account: string | null;
      guest: string | null;
      letters: string;
      times: number;
      expires: number | null;
    }[];
  const seen: string[] = [];
  const play = async (owner: Owner, now: number) => {
    const { id } = await r.start(owner, next, now);
    seen.push(lettersOf(id));
    await r.play(owner, { id, steps: puzzleOf(r, id).answer.words }, now + 5);
  };
  for (let i = 0; i < 4; i++) await play(guest, i * 100);
  assert.deepEqual(
    met().map(({ guest, times }) => [guest, times]),
    Array.from({ length: 4 }, () => ['browser', 1]),
  );
  assert.ok(met().every(({ expires }) => expires! > 360 * DAY));
  // The account has met one of them already.
  await r.start(ann, next, 500);
  r.sqlite
    .prepare('UPDATE spell_letters SET letters=? WHERE account=?')
    .run(seen[0], 'ann');
  await claimAttempts(r.db, 'ann', 'browser');
  assert.equal(met().length, 4);
  assert.ok(
    met().every(({ account, expires }) => account === 'ann' && !expires),
  );
  for (let i = 0; i < 4; i++) await play(ann, 1000 + i * 100);
  assert.equal(new Set(seen).size, seen.length);
  // A link brings its own letters, which then count as met.
  const link = await r.start(bob, free, 0);
  assert.deepEqual(
    met()
      .filter(({ account }) => account === 'bob')
      .map(({ letters }) => letters),
    [lettersOf(link.id)],
  );
});

void test('every way in opens the same words: a link, a saved puzzle, a challenge and a replay', async () => {
  const r = room(ALL_ON);
  const mine = await r.start(ann, next, 0);
  const { seed, revision, level } = mine;
  const { answer } = puzzleOf(r, mine.id);
  await r.play(ann, { id: mine.id, steps: answer.words }, 5000);
  await savePuzzle(r.db, 'ann', mine.id, 5000);
  r.sqlite
    .prepare(
      "INSERT INTO friendships(requester,addressee,status,created,updated) VALUES ('ann','bob','accepted',0,0)",
    )
    .run();
  await sendChallenges(r.db, 'ann', mine.id, ['bob'], 6000);
  const [sent] = (await r.shelf(bob, 7000)).challenges!;
  const [kept] = (await r.shelf(ann, 7000)).saved;
  const ways: [Owner, PuzzleSource][] = [
    [bob, { source: 'free', pattern: 'spell', level, seed, revision }],
    [bob, { source: 'challenge', challenge: sent.id }],
    [ann, { source: 'saved', save: kept.id }],
    [ann, { source: 'free', pattern: 'spell', level, replayOf: mine.id }],
  ];
  for (const [owner, wanted] of ways) {
    const { id } = await r.start(owner, wanted, 8000);
    assert.deepEqual(puzzleOf(r, id).answer, answer, wanted.source);
  }
});

void test('the page’s board holds only what a player may see', async () => {
  const r = room(ALL_ON);
  const view: SpellView = viewOf(await r.start(ann, { ...free, level: 9 }, 0));
  assert.deepEqual(Object.keys(view).toSorted(), [
    'extras',
    'game',
    'given',
    'letters',
    'salt',
    'slots',
    'verse',
    'words',
  ]);
  assert.deepEqual(view.extras, view.extras.toSorted());
  for (const digest of [...view.words, ...view.extras])
    assert.match(digest, /^[\da-f]{16}$/);
});
