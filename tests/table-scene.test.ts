import test from 'node:test';
import assert from 'node:assert/strict';

import { MOON, placeOf, tablePlace } from '../lib/scene.ts';
import { phaseName, type Phase } from '../lib/game/types.ts';

const phases = Object.keys(phaseName) as Phase[];
const place = (phase: Phase, winner = '', setup = false) =>
  tablePlace({ phase, winner }, setup);

// Both scripts run the same phases, so the phase alone decides the place.
void test('every phase of a table stands in a place with a picture and a moon', () => {
  const places = Object.fromEntries(
    phases.map((phase) => [phase, place(phase)]),
  );
  assert.deepEqual(places, {
    lobby: 'square',
    night: 'night',
    discovery: 'day',
    discussion: 'day',
    nomination: 'court',
    defense: 'court',
    voting: 'court',
    dayReview: 'court',
    ended: 'square',
  });
  for (const where of Object.values(places))
    assert.ok(Object.hasOwn(MOON, where));
});

void test('the Storyteller’s setup steps are by night, and only in the lobby', () => {
  for (const phase of phases)
    assert.equal(
      place(phase, '', true),
      phase === 'lobby' ? 'night' : place(phase),
    );
});

void test('no page outside a table stands in a table’s place', () => {
  for (const page of ['Play', 'Puzzles', 'Social', 'Rules', 'Profile', 'Other'])
    assert.ok(!phases.some((phase) => place(phase) === placeOf(page)));
});

void test('a won game ends in the winner’s own place, and one without a winner in the square', () => {
  assert.equal(place('ended', 'Good'), 'good');
  assert.equal(place('ended', 'Evil'), 'evil');
  assert.equal(place('ended', 'Good · Travelers: none won'), 'good');
  assert.equal(place('ended', 'Evil · The Storyteller was executed'), 'evil');
  assert.equal(place('ended', 'Jester · Sam'), 'jester');
  assert.equal(place('ended', 'Canceled by administration'), 'square');
  // Undoing the end or going back to the lobby leaves the ending at once.
  assert.equal(place('voting', 'Evil'), 'court');
  assert.equal(place('lobby', 'Good'), 'square');
  assert.ok(Object.hasOwn(MOON, 'good') && Object.hasOwn(MOON, 'evil'));
  assert.ok(Object.hasOwn(MOON, 'jester'));
});
