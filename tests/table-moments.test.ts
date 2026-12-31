// The table's phase-change moments: each names one public event of one
// game, so it plays once per device, and a rewind shows in the view as a
// newer correction message.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { newGame, newPlayer, role, type Game } from '../lib/game/types.ts';
import { pendingDeath } from '../lib/game/hms.ts';
import { buildFixture } from '../lib/staging/fixtures.ts';
import { MOTION } from '../lib/motion.ts';
import {
  bannerKey,
  cometMoment,
  deathLength,
  deathMoment,
  newestCorrection,
  strokeAt,
  titleMoment,
} from '../app/table/page/moment-keys.ts';
import { followVotes } from './end-day.ts';

const host = { id: 'host', host: true };
const NOW = Date.now();

void test('a night has its nightfall and each day its sunrise, the same for everyone', () => {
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
  // Every phase of one day shares its sunrise, so moving through the
  // day plays none.
  execute(day, host, { action: 'advance' }, NOW + 1);
  assert.equal(view(day, host, 2, NOW).phase, 'nomination');
  assert.equal(titleMoment(view(day, host, 2, NOW))?.key, dawn?.key);

  assert.equal(
    titleMoment(view(buildFixture('lobby', NOW), host, 1, NOW)),
    null,
  );
});

void test('a change of sky belongs to its game: the same night of a later game is a new event', () => {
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
  // Only public things: who, and their picture.
  for (const p of moment!.players)
    assert.deepEqual(Object.keys(p).sort(), [
      'avatar',
      'backdrop',
      'id',
      'name',
    ]);
  assert.deepEqual(deathMoment(view(g, host, 2, NOW)), moment);
  // Moving through the day keeps the same event, so nothing replays.
  execute(g, host, { action: 'advance' }, NOW + 1);
  assert.equal(deathMoment(view(g, seat, 3, NOW))?.key, moment?.key);
});

void test('the sunrise after a skipped night says so', () => {
  const g = buildFixture('discussion', NOW);
  const sunrise = () => titleMoment(view(g, host, 1, NOW));
  assert.equal(sunrise()?.skipped, undefined);
  g.dawnAnnouncement = { id: 'dawn', night: 1, names: [], skipped: true };
  assert.equal(sunrise()?.skipped, true);
  g.phase = 'night';
  assert.equal(sunrise()?.skipped, undefined);
});

void test('a Comet’s result is one event of its dawn, in the order announced, without a sign of who the Comet is', () => {
  const g = buildFixture('discussion', NOW);
  const [visited, other] = g.players;
  const looks = () =>
    [host, { id: g.players[4].id, host: false }].map((actor) =>
      cometMoment(view(g, actor, 1, NOW)),
    );
  g.dawnAnnouncement = { id: 'quiet', night: 1, names: [] };
  assert.deepEqual(looks(), [null, null], 'a dawn without a result');
  g.dawnAnnouncement = {
    id: 'dawn',
    night: 1,
    names: [visited.name],
    playerIds: [visited.id],
    comets: [
      { player: visited.id, name: visited.name, alignment: 'evil' },
      { player: other.id, name: other.name, alignment: 'neutral' },
    ],
  };
  const [teller, player] = looks();
  assert.deepEqual(teller, player);
  assert.equal(player?.key, 'comet:dawn');
  assert.deepEqual(
    player?.results.map((r) => [r.player, r.alignment]),
    [
      [visited.id, 'evil'],
      [other.id, 'neutral'],
    ],
  );
  for (const result of player!.results)
    assert.deepEqual(Object.keys(result).sort(), [
      'alignment',
      'avatar',
      'backdrop',
      'name',
      'player',
    ]);
  // The rest of the day keeps the same event; the night has none.
  execute(g, host, { action: 'advance' }, NOW + 1);
  assert.deepEqual(looks()[1], player);
  g.phase = 'night';
  assert.deepEqual(looks(), [null, null]);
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
  followVotes(g, NOW + 1);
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
  assert.deepEqual(
    [MOTION.nightfall, MOTION.sunrise, MOTION.phaseSign],
    [2400, 3200, 1800],
  );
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
  // The night and dawn turn the sky instead.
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

/** A Horrors day with a Vigilante, the vigilante's seat and a target. */
function vigilanteDay(curse?: 'amnesiac' | 'drunk') {
  const g = buildFixture('discussion', NOW, { script: 'horrorsPlus' });
  const [vigilante, target] = g.players.filter(
    (p) => p.alive && ['townsfolk'].includes(role(p.role)?.team ?? ''),
  );
  vigilante.role = 'vigilante';
  vigilante.shown = 'vigilante';
  delete vigilante.curse;
  if (curse) vigilante.curse = curse;
  delete target.curse;
  return { g, vigilante, target };
}

void test('a Vigilante’s kill by day is announced to every seat with the Vigilante named', () => {
  const { g, vigilante, target } = vigilanteDay();
  const seat = g.players.find((p) => p.alive && p.id !== vigilante.id)!;
  const look = (id = seat.id) =>
    deathMoment(view(g, { id, host: false }, 1, NOW));
  const before = look()?.key;
  execute(
    g,
    { id: vigilante.id, host: false },
    { action: 'vigilanteDeclare', target: target.id, confirm: true },
    NOW + 1,
  );
  // Declared, and still to be ruled on: nothing yet.
  assert.equal(look()?.key, before);
  execute(g, host, { action: 'ruleClaim' }, NOW + 2);
  settle(g, NOW + 3);
  assert.equal(target.alive, false);
  const moment = look();
  assert.equal(moment?.kind, 'declaration');
  assert.deepEqual(moment?.by, { name: vigilante.name, role: 'Vigilante' });
  assert.deepEqual(
    moment?.players.map((p) => p.name),
    [target.name],
  );
  // The same public moment on every seat and the Storyteller's screen.
  for (const p of g.players) assert.deepEqual(look(p.id), moment);
  assert.deepEqual(deathMoment(view(g, host, 1, NOW)), moment);
  // Moving through the day keeps the same event, so nothing replays.
  execute(g, host, { action: 'advance' }, NOW + 4);
  assert.equal(look()?.key, moment?.key);
});

void test('an Amnesiac’s kill names the role they declared, and a kill that fails announces nothing', () => {
  const amnesiac = vigilanteDay('amnesiac');
  execute(
    amnesiac.g,
    { id: amnesiac.vigilante.id, host: false },
    { action: 'vigilanteDeclare', target: amnesiac.target.id, confirm: true },
    NOW + 1,
  );
  execute(amnesiac.g, host, { action: 'ruleClaim' }, NOW + 2);
  settle(amnesiac.g, NOW + 3);
  const seen = deathMoment(
    view(amnesiac.g, { id: amnesiac.target.id, host: false }, 1, NOW),
  );
  assert.deepEqual(seen?.by, {
    name: amnesiac.vigilante.name,
    role: 'Vigilante',
  });

  // A Drunk Vigilante's declaration has no effect: no announcement.
  const drunk = vigilanteDay('drunk');
  const look = () =>
    deathMoment(view(drunk.g, { id: drunk.target.id, host: false }, 1, NOW));
  const before = look()?.key;
  execute(
    drunk.g,
    { id: drunk.vigilante.id, host: false },
    { action: 'vigilanteDeclare', target: drunk.target.id, confirm: true },
    NOW + 1,
  );
  execute(drunk.g, host, { action: 'ruleClaim' }, NOW + 2);
  settle(drunk.g, NOW + 3);
  assert.equal(drunk.target.alive, true);
  assert.equal(look()?.key, before);
  assert.notEqual(look()?.kind, 'declaration');
});
