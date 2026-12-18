// A tab's side of a held house place: when it asks for the place back after
// a lost connection, and when it tells the player the place was not kept.
import test from 'node:test';
import assert from 'node:assert/strict';
import { returnStep, type HouseTab } from '../lib/game/house-return.ts';

const DISCOVERY = { discovery: true };

void test('the tab that was inside asks for its place once on each new connection', () => {
  // Inside on connection a.
  let tab: HouseTab = returnStep(null, 'a', { visit: 'a', ...DISCOVERY }).tab;
  assert.deepEqual(tab, { session: 'a', seen: true });
  // The connection is lost. On b, the last view still shows the visit on
  // a: the tab asks at once, naming a.
  let step = returnStep(tab, 'b', { visit: 'a', ...DISCOVERY });
  assert.equal(step.ask, 'a');
  tab = step.tab;
  // The view now shows the held place: nothing more to ask on b.
  step = returnStep(tab, 'b', { hold: 'a', ...DISCOVERY });
  assert.deepEqual(step, { tab });
  // b drops before the answer; on c the tab asks again.
  step = returnStep(tab, 'c', { hold: 'a', ...DISCOVERY });
  assert.equal(step.ask, 'a');
  // The table put the seat back, on c: the tab is inside again.
  step = returnStep(step.tab, 'c', { visit: 'c', ...DISCOVERY });
  assert.deepEqual(step, { tab: { session: 'c', seen: true } });
  // While its own connection holds the visit there is nothing to ask,
  // also when a poll shows the place held from this very connection.
  assert.deepEqual(returnStep(step.tab, 'c', { hold: 'c', ...DISCOVERY }), {
    tab: step.tab,
  });
});

void test('a refresh returns the tab that was inside, and a tab that never was asks for nothing', () => {
  // A page loaded after a refresh knows the connection from storage.
  const reloaded: HouseTab = { session: 'a', seen: false };
  assert.equal(returnStep(reloaded, 'b', { hold: 'a', ...DISCOVERY }).ask, 'a');
  // Another tab of the seat sees the same held place and stays out of it.
  assert.deepEqual(returnStep(null, 'z', { hold: 'a', ...DISCOVERY }), {
    tab: null,
  });
  assert.deepEqual(returnStep(null, 'z', { visit: 'a', ...DISCOVERY }), {
    tab: null,
  });
});

void test('a place that was not kept is reported once, and only to the page that lost it', () => {
  const inside: HouseTab = { session: 'a', seen: true };
  // Back after the 30 seconds: no visit, nothing held.
  assert.deepEqual(returnStep(inside, 'b', DISCOVERY), {
    tab: null,
    lost: true,
  });
  assert.deepEqual(returnStep(null, 'b', DISCOVERY), { tab: null });
  // Asked first on a view from before the loss, then shown the truth.
  const asked = returnStep(inside, 'b', { visit: 'a', ...DISCOVERY }).tab;
  assert.deepEqual(returnStep(asked, 'b', DISCOVERY), {
    tab: null,
    lost: true,
  });
  // Discovery is over: there is nothing to say.
  assert.deepEqual(returnStep(inside, 'b', { discovery: false }), {
    tab: null,
  });
  // A refreshed page saw no house itself: it says nothing either.
  assert.deepEqual(returnStep({ session: 'a', seen: false }, 'b', DISCOVERY), {
    tab: null,
  });
  // The seat left the house on this connection: forgotten, nothing lost.
  assert.deepEqual(returnStep(inside, 'a', DISCOVERY), { tab: null });
  // Another tab took the place over: forgotten, nothing lost, nothing asked.
  for (const place of [{ visit: 'other' }, { hold: 'other' }])
    assert.deepEqual(returnStep(inside, 'b', { ...place, ...DISCOVERY }), {
      tab: null,
    });
});
