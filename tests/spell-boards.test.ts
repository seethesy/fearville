import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { SPELL_LEVELS } from '../lib/puzzles/spell/board.ts';
import { dealSpell, letterSets, lettersOf } from '../lib/puzzles/spell/deal.ts';
import { nextSpell } from '../lib/puzzles/spell/next.ts';
import type { Level } from '../lib/rite/levels.ts';
import { rng } from '../lib/rite/random.ts';
import { playOn, sameTwice, wrongWith } from './spell-boards-audit.ts';

const LEVELS = Object.keys(SPELL_LEVELS).map(Number) as Level[];

/**
 * Puzzles that links and attempts already point at. When this fails, a change
 * deals other puzzles from old seeds: it needs a revision of its own in
 * `lib/puzzles/room-deals.ts`, and these stay as they are.
 */
const DEALT: Record<Level, string> = {
  1: 'eacd750ffc8a',
  2: 'a4c6c9b6be5e',
  3: '5b0cbeb3c550',
  4: '820da2195c2f',
  5: '51126f9ae62b',
  6: 'a252b33a023c',
  7: '52861d492370',
  8: '15fd088248ad',
  9: '69db34b8456f',
  10: '29347fed76ee',
};

void test('a seed deals one puzzle for good', () => {
  for (const level of LEVELS) {
    const digest = createHash('sha256')
      .update(JSON.stringify(dealSpell('raven.1', level)))
      .digest('hex')
      .slice(0, 12);
    assert.equal(digest, DEALT[level], `level ${level}`);
    assert.ok(sameTwice('candle.2', level));
  }
});

void test('every puzzle keeps the rules of its level', () => {
  for (const level of LEVELS)
    for (let i = 0; i < 12; i++)
      assert.deepEqual(
        wrongWith(dealSpell(`rules ${i}`, level), level).wrong,
        [],
        `level ${level}, seed ${i}`,
      );
});

void test('the check finds what it looks for', () => {
  const deal = dealSpell('raven.1', 5);
  const { board, answer } = deal;
  const wrong = (change: Partial<typeof deal>) =>
    wrongWith({ ...deal, ...change }, 5).wrong.join();
  assert.match(wrong({ answer: { ...answer, extras: [] } }), /extra words/);
  assert.match(wrong({ board: { ...board, given: [] } }), /letters shown/);
  const [first, ...rest] = board.slots;
  const moved = { ...board, slots: [{ ...first, x: first.x + 1 }, ...rest] };
  assert.notEqual(wrong({ board: moved }), '');
});

void test('a level has at least 400 sets of letters, each once', () => {
  for (const level of LEVELS) {
    const sets = letterSets(level);
    assert.ok(sets.length >= 400, `level ${level} has ${sets.length}`);
    assert.equal(new Set(sets).size, sets.length);
  }
});

void test('the end of a seed names another puzzle of the same letters', () => {
  const same = ['.1', '.2', '.3'].map((end) => dealSpell(`night-a${end}`, 6));
  const letters = same.map(({ board }) =>
    board.letters.split('').toSorted().join(''),
  );
  assert.deepEqual(new Set(letters), new Set([lettersOf('night-a', 6)]));
  assert.equal(new Set(same.map(({ answer }) => answer.words.join())).size, 3);
});

void test('no set of letters comes back before every other was dealt', () => {
  const count = letterSets(3).length;
  const { letters } = playOn(3, count + 1);
  assert.equal(new Set(letters.slice(0, count)).size, count);
  assert.ok(letters.slice(0, count).includes(letters[count]));
});

void test('a player meets fewer of their last words at every level', () => {
  for (const level of LEVELS) {
    const liked = playOn(level, 40).share;
    const plain = playOn(level, 40, { plain: true }).share;
    assert.ok(liked < plain, `level ${level}: ${liked} and ${plain}`);
  }
});

void test('the last set due is found among thousands', () => {
  const sets = letterSets(7);
  const last = sets[1234];
  const times = new Map(sets.map((each) => [each, each === last ? 1 : 2]));
  const random = rng('last');
  const next = nextSpell(
    7,
    { times, recent: new Set() },
    { draw: () => `night-${Math.floor(random() * 2 ** 32).toString(16)}` },
  );
  assert.equal(lettersOf(next.seed, 7), last);
  assert.equal(next.times, 2);
});
