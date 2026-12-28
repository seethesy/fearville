import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { INFLUENCE_RELEASED } from '../lib/game/signals/gate.ts';
import { sceneOf } from '../lib/game/signals/shadow.ts';
import { obligation } from '../lib/game/storyteller/director.ts';
import { seatId } from '../lib/game/storyteller/fixture.ts';
import { influenceReport } from './influence-report.ts';
import { DIVIDED, librarian, WINDOW } from './signals-scene.ts';
import { play } from './signals-trial.ts';

void test('a scene weighs what the server is about to give and touches nothing', () => {
  const { g, d } = librarian();
  const before = JSON.stringify([g, d]);
  const calm = sceneOf(g, d, null, WINDOW)!;
  assert.equal(calm.lean.why, 'no-evidence');
  assert.equal(calm.lean.selected, calm.lean.baseline);
  assert.ok(calm.options > 1);
  const hot = sceneOf(g, d, DIVIDED, WINDOW)!;
  assert.equal(hot.lean.baseline, calm.lean.baseline);
  assert.ok(hot.lean.pool.length > 1);
  assert.equal(hot.contested, 8);
  assert.equal(JSON.stringify([g, d]), before);
  // Any other task is no scene.
  g.done.push('hoflibrarian:' + seatId(1), 'teacher:' + seatId(3));
  assert.equal(sceneOf(g, d, DIVIDED, WINDOW), null);
});

void test('with no legal clue, or for an impaired player, nothing is proposed', () => {
  const none = librarian();
  // Nobody else holds a Villager role: there is no true clue to give.
  for (const p of none.g.players.slice(1)) p.role = 'monster';
  assert.equal(obligation(none.g, WINDOW).kind, 'step');
  const empty = sceneOf(none.g, none.d, DIVIDED, WINDOW)!;
  assert.deepEqual(
    [empty.options, empty.lean],
    [0, { baseline: null, selected: null, why: 'no-options', pool: [] }],
  );
  const { g, d } = librarian();
  g.players[0].poisoned = true;
  const impaired = sceneOf(g, d, DIVIDED, WINDOW)!;
  assert.equal(impaired.impaired, true);
  assert.deepEqual(impaired.lean.pool, []);
  assert.equal(impaired.lean.selected, null);
});

void test('a table that is listened to plays exactly as one that is not', () => {
  const game = { seed: 'equal', seats: 10, refresh: true };
  const heard = play(game);
  const deaf = play({ ...game, listen: false });
  assert.ok(heard.observations.length > 20);
  assert.ok(heard.scenes.length);
  assert.equal(deaf.scenes.length, 0);
  assert.deepEqual(heard.events, deaf.events);
  assert.equal(heard.faults, 0);
});

void test('the committed influence report is what its games give now [slow]', () => {
  const { text, gates } = influenceReport();
  assert.equal(
    readFileSync(
      new URL('../docs/storyteller-public-influence.md', import.meta.url),
      'utf8',
    ),
    text,
    'Run node --experimental-strip-types scripts/generate-influence-report.mjs',
  );
  // Nothing said at a table may change a game before all of this is shown.
  assert.equal(
    INFLUENCE_RELEASED,
    gates.every((g) => g.passed),
  );
});
