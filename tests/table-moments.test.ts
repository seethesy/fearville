// The table's phase-change moments: each names one public event of one
// game, so it plays once per device, and a rewind shows in the view as a
// newer correction message.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { newGame, newPlayer, type Game } from '../lib/game/types.ts';
import { pendingDeath } from '../lib/game/hms.ts';
import { buildFixture } from '../lib/staging/fixtures.ts';
import { MOTION } from '../lib/motion.ts';
import {
  bannerKey,
  deathLength,
  deathMoment,
  newestCorrection,
  strokeAt,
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

void test('dawn announces the night deaths in order, and every seat sees the same public moment', () => {
  const g = newGame('TEST', 'Host');
  g.players = [1, 2, 3, 4, 5].map((n) => newPlayer(`Player ${n}`, n));
  g.phase = 'night';
  g.night = 2;
  for (const i of [3, 1]) {
    g.players[i].alive = false;
    g.players[i].nightDeath = 2;
  }
  const seat = { id: g.players[0].id, host: false };
  // Before dawn no seat has anything to announce.
  assert.equal(deathMoment(view(g, seat, 1, NOW)), null);
  execute(g, host, { action: 'dawn', override: true }, NOW);
  const moment = deathMoment(view(g, seat, 2, NOW));
  assert.equal(moment?.kind, 'dawn');
  assert.equal(moment?.number, 2);
  assert.equal(moment?.key, `death:${g.dawnAnnouncement!.id}`);
  assert.deepEqual(
    moment?.players.map((p) => p.name),
    g.dawnAnnouncement!.names,
  );
  // Only public things: who, and their portrait.
  for (const p of moment!.players)
    assert.deepEqual(Object.keys(p).sort(), ['avatar', 'id', 'name']);
  assert.deepEqual(deathMoment(view(g, host, 2, NOW)), moment);
  // Moving through the day keeps the same event, so nothing replays.
  execute(g, host, { action: 'advance' }, NOW + 1);
  assert.equal(deathMoment(view(g, seat, 3, NOW))?.key, moment?.key);
});

/** Confirm every pending death with the form's defaults. */
function settle(g: Game, at: number) {
  for (let d = pendingDeath(g); d; d = pendingDeath(g)) {
    const control = view(g, host, 1, at).controls.find(
      (x) => x.action === 'resolveDeath',
    )!;
    const base = Object.fromEntries(
      control.fields.map((f) => [f.key, f.value ?? '']),
    );
    execute(g, host, { ...base, action: 'resolveDeath', death: d.id }, at);
  }
}

void test('an execution is announced once its death is public, until the next dawn', () => {
  const g = buildFixture('day-review', NOW);
  const seat = g.players.find((p) => p.alive)!;
  const look = () => deathMoment(view(g, { id: seat.id, host: false }, 1, NOW));
  assert.equal(look(), null);
  execute(g, host, { action: 'finishDay' }, NOW + 1);
  // Chosen, but the death is still the Storyteller's to resolve.
  assert.ok(g.execution);
  assert.equal(look(), null);
  settle(g, NOW + 2);
  const executed = g.players.find((p) => p.id === g.execution)!;
  const moment = look();
  assert.equal(moment?.kind, 'execution');
  assert.equal(moment?.number, g.day);
  assert.deepEqual(
    moment?.players.map((p) => p.name),
    [executed.name],
  );
  // The night that follows keeps the same event, so it does not replay.
  execute(g, host, { action: 'finishDay' }, NOW + 3);
  assert.equal(g.phase, 'night');
  assert.equal(look()?.key, moment?.key);
});

void test('one death lasts the death length with its first stroke at 1.8 s; each further death adds its extra', () => {
  assert.equal(deathLength(1), MOTION.death);
  assert.equal(deathLength(3), MOTION.death + 2 * MOTION.deathExtra);
  assert.equal(strokeAt(0), 1800);
  assert.equal(strokeAt(1), 1800 + MOTION.deathExtra);
});

void test('the banner change belongs to each day phase but Discovery, and to each ballot of a day', () => {
  const g = buildFixture('discussion', NOW);
  const keys = [bannerKey(view(g, host, 1, NOW))];
  for (let i = 0; i < 2; i++) {
    execute(g, host, { action: 'advance' }, NOW + i + 1);
    keys.push(bannerKey(view(g, host, 1, NOW)));
  }
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(keys.every(Boolean));
  // The night and dawn have the title card instead.
  for (const fixture of ['night-2-no-rite', 'discovery', 'lobby'] as const)
    assert.equal(
      bannerKey(view(buildFixture(fixture, NOW), host, 1, NOW)),
      null,
    );
  // A second nomination of the same day is a new change.
  const nominations = view(buildFixture('nomination', NOW), host, 1, NOW);
  assert.notEqual(
    bannerKey(nominations),
    bannerKey({ ...nominations, ballots: [{} as never] }),
  );
  // So is each nomination's defence.
  assert.notEqual(
    bannerKey(view(buildFixture('defense', NOW), host, 1, NOW)),
    bannerKey({
      ...view(buildFixture('defense', NOW), host, 1, NOW),
      active: null,
    }),
  );
});
