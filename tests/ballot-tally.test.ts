import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ballotTally,
  neededText,
  voteAnswer,
  votesToExecute,
} from '../app/table/page/tally.ts';

void test('each eligible player is grouped by answer, and missing votes are waiting', () => {
  const tally = ballotTally({
    votes: { a: true, b: false, c: null, d: true, outsider: true },
    eligible: ['a', 'b', 'c', 'd', 'e'],
    threshold: 3,
  });
  assert.deepEqual(tally.groups, {
    yes: ['a', 'd'],
    no: ['b'],
    abstain: ['c'],
    waiting: ['e'],
  });
  // A vote from someone who is not eligible is not counted.
  assert.equal(tally.yes, 2);
  assert.equal(tally.needed, 1);
  assert.equal(tally.reached, false);
  assert.equal(tally.scale, 5);
  assert.equal(voteAnswer({ a: null }, 'a'), 'abstain');
  assert.equal(voteAnswer({}, 'a'), 'waiting');
});

void test('the yes votes reach the threshold and never need fewer than none', () => {
  const tally = ballotTally({
    votes: { a: true, b: true, c: true },
    eligible: ['a', 'b', 'c'],
    threshold: 2,
  });
  assert.equal(tally.needed, 0);
  assert.equal(tally.reached, true);
  assert.equal(neededText(tally.needed), 'Enough to execute');
});

void test('the meter is never shorter than the threshold', () => {
  const tally = ballotTally({ votes: {}, eligible: ['a'], threshold: 3 });
  assert.equal(tally.scale, 3);
  assert.equal(ballotTally({ votes: {}, eligible: [], threshold: 0 }).scale, 1);
});

void test('the threshold and what is still needed read as words', () => {
  assert.equal(votesToExecute(6), '6 votes to execute');
  assert.equal(votesToExecute(1), '1 vote to execute');
  assert.equal(neededText(2), '2 more needed');
  assert.equal(neededText(1), '1 more needed');
});
