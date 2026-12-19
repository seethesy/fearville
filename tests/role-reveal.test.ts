import test from 'node:test';
import assert from 'node:assert/strict';
import { MOTION } from '../lib/motion.ts';
import {
  revealFaceShown,
  revealHidePhase,
  revealNext,
  revealOpenPhase,
  type RevealPhase,
} from '../lib/role-reveal.ts';

/** Runs a card from opening until it rests, with the time of each phase. */
function timeline(reduced: boolean) {
  let phase: RevealPhase = revealOpenPhase(reduced);
  let at = 0;
  const steps: [RevealPhase, number][] = [[phase, at]];
  for (let next = revealNext(phase); next; next = revealNext(phase)) {
    at += next.after;
    phase = next.phase;
    steps.push([phase, at]);
  }
  return steps;
}

void test('the card shows its back, rises, then turns to its face in about a second', () => {
  assert.deepEqual(timeline(false), [
    ['rising', 0],
    ['turning', MOTION.revealRise],
    ['face', MOTION.revealRise + MOTION.revealTurn],
  ]);
  assert.equal(MOTION.revealRise, 400);
  assert.equal(MOTION.revealTurn, 600);
});

void test('with less motion the card opens face up and nothing rises or turns', () => {
  assert.deepEqual(timeline(true), [['face', 0]]);
  assert.equal(revealHidePhase('face', true), 'closed');
});

void test('role content exists only from the start of the turn', () => {
  assert.equal(revealFaceShown('closed'), false);
  assert.equal(revealFaceShown('rising'), false);
  assert.equal(revealFaceShown('turning'), true);
  assert.equal(revealFaceShown('face'), true);
  assert.equal(revealFaceShown('hiding'), true);
});

void test('Hide turns a face-up card back before it closes', () => {
  assert.equal(revealHidePhase('face', false), 'hiding');
  assert.deepEqual(revealNext('hiding'), {
    phase: 'closed',
    after: MOTION.revealTurn,
  });
  // Before the face shows there is nothing to turn back.
  assert.equal(revealHidePhase('rising', false), 'closed');
  assert.equal(revealHidePhase('turning', false), 'closed');
  assert.equal(revealHidePhase('hiding', false), 'hiding');
});
