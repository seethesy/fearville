// The table's phase-change moments: each names one public event of one
// game, so it plays once per device, and a rewind shows in the view as a
// newer correction message.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { buildFixture } from '../lib/staging/fixtures.ts';
import {
  newestCorrection,
  titleMoment,
} from '../app/table/page/moment-keys.ts';

const host = { id: 'host', host: true };
const NOW = Date.now();

void test('a night has the nightfall card and each day its dawn card, the same for everyone', () => {
  const night = buildFixture('night-2-no-rite', NOW);
  const seat = night.players[2].id;
  const card = titleMoment(view(night, host, 1, NOW));
  assert.equal(card?.kind, 'night');
  assert.equal(card?.number, 2);
  assert.deepEqual(
    titleMoment(view(night, { id: seat, host: false }, 1, NOW)),
    card,
  );

  const day = buildFixture('discussion', NOW);
  const dawn = titleMoment(view(day, host, 1, NOW));
  assert.equal(dawn?.kind, 'dawn');
  assert.equal(dawn?.number, 1);
  // Every phase of one day shares its dawn card, so moving through the
  // day plays none.
  execute(day, host, { action: 'advance' }, NOW + 1);
  assert.equal(view(day, host, 2, NOW).phase, 'nomination');
  assert.equal(titleMoment(view(day, host, 2, NOW))?.key, dawn?.key);

  assert.equal(
    titleMoment(view(buildFixture('lobby', NOW), host, 1, NOW)),
    null,
  );
});

void test('a card belongs to its game: the same night of a later game is a new event', () => {
  const g = buildFixture('night-2-no-rite', NOW);
  const first = titleMoment(view(g, host, 1, NOW))?.key;
  g.gameStartedAt = (g.gameStartedAt ?? 0) + 1;
  assert.notEqual(titleMoment(view(g, host, 1, NOW))?.key, first);
});

void test('a rewind brings a newer correction message to every seat', () => {
  const g = buildFixture('discussion', NOW);
  const seat = g.players[3].id;
  const before = newestCorrection(view(g, { id: seat, host: false }, 1, NOW));
  execute(g, host, { action: 'advance' }, NOW + 1);
  assert.equal(
    newestCorrection(view(g, { id: seat, host: false }, 2, NOW)),
    before,
  );
  execute(g, host, { action: 'undo' }, NOW + 2);
  const after = view(g, { id: seat, host: false }, 3, NOW);
  assert.equal(after.phase, 'discussion');
  assert.ok(newestCorrection(after) > before);
});
