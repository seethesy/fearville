import test from 'node:test';
import assert from 'node:assert/strict';
import { MOTION } from '../lib/motion.ts';
import {
  VOTE_RESULT_LEAD,
  voteResultTimeline,
} from '../app/table/page/vote-result-timing.ts';
import { countSoFar, voteVerdict } from '../app/table/page/tally.ts';

void test('ten answers follow each other at the vote step and land within the cap', () => {
  const t = voteResultTimeline(10);
  assert.equal(t.step, MOTION.voteStep);
  assert.equal(t.answers.length, 10);
  assert.equal(t.answers[0], VOTE_RESULT_LEAD);
  for (let i = 1; i < 10; i++)
    assert.equal(t.answers[i] - t.answers[i - 1], MOTION.voteStep);
  assert.ok(t.verdict > t.answers.at(-1)!);
  assert.ok(t.landed <= MOTION.voteMax);
});

void test('many voters shorten the gap so the verdict still lands within the cap', () => {
  for (const n of [19, 20, 40]) {
    const t = voteResultTimeline(n);
    assert.ok(t.step < MOTION.voteStep, `${n} voters`);
    assert.ok(t.landed <= MOTION.voteMax + 1e-9, `${n} voters`);
    assert.ok(t.verdict > t.answers.at(-1)!, `${n} voters`);
  }
});

void test('a vote with no voters stamps its verdict after the lead', () => {
  const t = voteResultTimeline(0);
  assert.deepEqual(t.answers, []);
  assert.equal(t.verdict, VOTE_RESULT_LEAD);
  assert.ok(t.release > t.landed);
});

void test('the count climbs with each answer and ends at the real result', () => {
  const votes = { a: true, b: false, c: null, d: true, e: true };
  const voters = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual(countSoFar(votes, voters, 0), { yes: 0, no: 0, abstain: 0 });
  assert.deepEqual(countSoFar(votes, voters, 2), { yes: 1, no: 1, abstain: 0 });
  assert.deepEqual(countSoFar(votes, voters, 5), { yes: 3, no: 1, abstain: 1 });
});

void test('the verdict says whether the yes count qualifies for execution', () => {
  assert.equal(voteVerdict(3, 3).qualifies, true);
  assert.equal(voteVerdict(3, 3).line, 'Qualifies for execution.');
  assert.equal(voteVerdict(2, 3).qualifies, false);
  assert.equal(voteVerdict(2, 3).line, 'Does not qualify for execution.');
});
