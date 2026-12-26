import test from 'node:test';
import assert from 'node:assert/strict';

import { MOON, placeOf, tablePlace } from '../lib/scene.ts';
import { phaseName, type Phase } from '../lib/game/types.ts';

const phases = Object.keys(phaseName) as Phase[];

// Both scripts run the same phases, so the phase alone decides the place.
void test('every phase of a table stands in a place with a picture and a moon', () => {
  const places = Object.fromEntries(
    phases.map((phase) => [phase, tablePlace(phase)]),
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
  for (const place of Object.values(places))
    assert.ok(Object.hasOwn(MOON, place));
});

void test('the Storyteller’s setup steps are by night, and only in the lobby', () => {
  for (const phase of phases)
    assert.equal(
      tablePlace(phase, true),
      phase === 'lobby' ? 'night' : tablePlace(phase),
    );
});

void test('no page outside a table stands in a table’s place', () => {
  for (const page of ['Play', 'Puzzles', 'Social', 'Rules', 'Profile', 'Other'])
    assert.ok(!phases.some((phase) => tablePlace(phase) === placeOf(page)));
});
