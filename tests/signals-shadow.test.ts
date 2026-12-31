import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { INFLUENCE_RELEASED } from '../lib/game/signals/gate.ts';
import {
  recordedPairs,
  stands,
  type ChanceRow,
  type InfluenceRecord,
  type PairRow,
} from '../lib/game/signals/influence-record.ts';
import { releaseGates } from '../lib/game/signals/influence-report.ts';
import { sceneOf } from '../lib/game/signals/shadow.ts';
import { obligation } from '../lib/game/storyteller/director.ts';
import { seatId } from '../lib/game/storyteller/fixture.ts';
import { influenceReport, playJob, recordOf } from './influence-report.ts';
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
  const game = { seed: 'b', seats: 10, refresh: true };
  const heard = play(game);
  const deaf = play({ ...game, listen: false });
  assert.ok(heard.observations.length > 20);
  assert.ok(heard.scenes.length);
  assert.equal(deaf.scenes.length, 0);
  assert.deepEqual(heard.events, deaf.events);
  assert.equal(heard.faults, 0);
});

void test('recorded games come back as they were played', () => {
  const o = {
    seed: 'trial-1',
    script: 'horrors' as const,
    refresh: true,
    seats: 10,
  };
  const chance = playJob({ kind: 'chance', group: 0, game: 0 }) as ChanceRow;
  const pair = playJob({ kind: 'pair', group: 0, game: 0 }) as PairRow;
  const job = (kind: 'chance' | 'pair') => ({ kind, group: 0, game: 0 });
  const kept = recordOf([job('chance'), job('pair')], [chance, pair]);
  assert.deepEqual(kept.chances[0].games, [chance]);
  const [{ alone }] = recordedPairs(kept)[0].pairs;
  const { good, faults, clues } = play(o);
  assert.deepEqual(
    [alone.good, alone.faults, alone.clues],
    [good, faults, clues.filter((c) => c.sound).length],
  );
  // It stands while its first games go the same way, however many there are.
  const again = structuredClone({
    chances: [kept.chances[0]],
    pairs: [kept.pairs[0]],
  });
  const longer = structuredClone(kept);
  longer.chances[0].games.push([1, 2, 0, 1, 1]);
  assert.ok(stands(longer, again));
  assert.ok(!stands(kept, { ...again, chances: [longer.chances[0]] }));
  again.pairs[0].pairs[0][0][1]++;
  assert.ok(!stands(kept, again));
});

void test('no gate that rests on the recorded games passes without them', () => {
  const side = [1, 40, 3, 1, 1, 1, 0] as PairRow[0];
  const record = (weighed: number[], pairs: PairRow[]): InfluenceRecord => ({
    command: 'node',
    seats: 10,
    chances: weighed.map((n, i) => ({
      name: 'Standard',
      chance: i / 2,
      games: [[1, n, 0, n, 0]],
    })),
    pairs: [{ name: 'Standard', pairs }],
  });
  const passed = (r: InfluenceRecord | null) =>
    releaseGates({ shadow: [], record: r, sides: null, playtests: false })
      .filter((g) => /^(Clue choices|The server|Good wins)/.test(g.name))
      .map((g) => g.passed);
  assert.deepEqual(passed(null), [false, false, false]);
  const even = Array.from({ length: 40 }, (): PairRow => [side, side, 1]);
  assert.deepEqual(passed(record([1, 2], even)), [true, true, true]);
  // One chance at which games offer less is enough to fail.
  assert.deepEqual(passed(record([0, 9], even)), [false, true, true]);
  assert.deepEqual(passed(record([1], [])), [true, false, false]);
  const lost = side.with(0, 0) as PairRow[0];
  const stopped = side.with(6, 1) as PairRow[0];
  assert.deepEqual(passed(record([1], [...even, [side, stopped, 1]])), [
    true,
    false,
    true,
  ]);
  assert.deepEqual(
    passed(
      record(
        [1],
        [...even, ...even.slice(20).map((): PairRow => [side, lost, 0])],
      ),
    ),
    [true, true, false],
  );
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
