import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { execute, nightChoiceTask } from '../lib/game/engine.ts';
import type { Projection } from '../lib/game/signals/graph.ts';
import { sceneOf } from '../lib/game/signals/shadow.ts';
import {
  directorTurn,
  enableAutomatic,
  obligation,
} from '../lib/game/storyteller/director.ts';
import { organizedLanterns, seatId } from '../lib/game/storyteller/fixture.ts';
import { influenceReport } from './influence-report.ts';
import { play } from './signals-trial.ts';

const DIVIDED: Projection = {
  version: 'controversy-1',
  night: 1,
  watermark: 'w',
  audience: [],
  edges: [],
  controversies: Array.from({ length: 8 }, (_, i) => ({
    id: 'controversy:' + seatId(i + 1),
    subject: seatId(i + 1),
    support: 0.5,
    oppose: 0.5,
    heat: (i + 1) / 8,
  })),
  comparisons: [],
  acts: [],
};
const WINDOW = 60_001;
/** The example's Librarian, about to be told something. */
function librarian() {
  let g = organizedLanterns();
  let d = enableAutomatic(g, 'shadow');
  const detective = seatId(5);
  execute(
    g,
    { id: detective, host: false },
    {
      action: 'nightChoice',
      task: 'detective:' + detective,
      round: nightChoiceTask(g, detective)!.round,
      target: seatId(2),
      target2: seatId(4),
    },
    10,
  );
  for (let i = 0; i < 20; i++) {
    const o = obligation(g, WINDOW);
    if (o.kind === 'step' && o.key.endsWith('hoflibrarian:' + seatId(1)))
      return { g, d };
    ({ game: g, director: d } = directorTurn(g, d, i, WINDOW)!);
  }
  throw new Error('The Librarian was never due.');
}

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
  assert.equal(heard.ending, deaf.ending);
});

void test('the committed influence report is what its games give now [slow]', () => {
  assert.equal(
    readFileSync(
      new URL('../docs/storyteller-public-influence.md', import.meta.url),
      'utf8',
    ),
    influenceReport(),
    'Run node --experimental-strip-types scripts/generate-influence-report.mjs',
  );
});
