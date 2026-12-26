import test from 'node:test';
import assert from 'node:assert/strict';
import { MOTION } from '../lib/motion.ts';
import {
  revealFaceShown,
  revealHidePhase,
  revealNext,
  revealOpenPhase,
  revealTurnPhase,
  type RevealPhase,
} from '../lib/role-reveal.ts';
import { cardDealt, cardSeal } from '../app/table/page/turned-card.ts';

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

const card = {
  id: 'judge',
  name: 'Judge',
  description: '',
  alignment: 'good' as const,
  tips: [],
  curse: null,
  told: [],
  roles: null,
};

void test('a dealt card waits for the tap, then turns', () => {
  assert.equal(revealNext('dealt'), null);
  assert.equal(revealFaceShown('dealt'), false);
  assert.equal(revealTurnPhase(false), 'turning');
  assert.equal(revealTurnPhase(true), 'face');
  // Put away unseen, it closes at once.
  assert.equal(revealHidePhase('dealt', false), 'closed');
});

void test('the card is dealt on the first night until it is turned', () => {
  const seal = cardSeal(card);
  assert.equal(cardDealt({ phase: 'night', night: 1 }, seal, undefined), true);
  const kept = { seal, told: 0 };
  assert.equal(cardDealt({ phase: 'night', night: 1 }, seal, kept), false);
  // A device that joins on a later day starts with the card put away.
  assert.equal(
    cardDealt({ phase: 'discovery', night: 1 }, seal, undefined),
    false,
  );
});

void test('a changed role, side or curse deals the card again', () => {
  const kept = { seal: cardSeal(card), told: 0 };
  for (const changed of [
    { ...card, id: 'haunt', name: 'Haunt' },
    { ...card, alignment: 'evil' as const },
    { ...card, curse: { id: 'vengeful', name: 'Vengeful', description: '' } },
  ]) {
    const seal = cardSeal(changed);
    assert.equal(
      cardDealt({ phase: 'discussion', night: 2 }, seal, kept),
      true,
    );
    assert.equal(cardDealt({ phase: 'ended', night: 2 }, seal, kept), false);
  }
  // New words about the same card do not.
  const reworded = { ...card, description: 'New', told: ['x'] };
  assert.equal(cardSeal(reworded), kept.seal);
});
