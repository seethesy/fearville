import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, newPlayer, role } from '../lib/game/types.ts';
import { execute } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { savedGame } from '../lib/game/saved-state.ts';
import { setupIssues } from '../lib/game/engine.ts';
import { dealRoles } from './setup-picks.ts';
const host = { id: 'host', host: true };
function setup() {
  const g = newGame('TEST', 'Host');
  g.players = ['mortician', 'doctor', 'judge', 'basilisk', 'monster'].map(
    (r, i) => ({ ...newPlayer(r, i + 1), role: r, shown: r }),
  );
  return g;
}
void test('Storyteller cannot move player seats', () => {
  const g = setup();
  const original = g.players.map((p) => p.seat);
  assert.throws(
    () =>
      execute(
        g,
        host,
        { action: 'moveSeat', player: g.players[0].id, seat: 3 },
        2,
      ),
    /own seats/,
  );
  assert.deepEqual(
    g.players.map((p) => p.seat),
    original,
  );
});
void test('night deaths are private until dawn; all seats receive the same announcement', () => {
  const g = setup();
  g.phase = 'night';
  g.night = 2;
  const p = g.players[1];
  p.alive = false;
  p.nightDeath = 2;
  const actor = { id: g.players[0].id, host: false };
  assert.equal(view(g, actor, 1, 1).dawnAnnouncement, null);
  assert.equal(view(g, actor, 1, 1).players[1].alive, true);
  execute(g, host, { action: 'dawn', override: true, reason: 'Test dawn' }, 2);
  assert.deepEqual(view(g, actor, 2, 2).dawnAnnouncement?.names, ['doctor']);
  assert.deepEqual(
    view(g, actor, 2, 2).dawnAnnouncement,
    view(g, host, 2, 2).dawnAnnouncement,
  );
  assert.equal(view(g, actor, 2, 2).players[1].alive, false);
});
void test('public counts never expose assigned characters', () => {
  const g = setup();
  g.players[3].role = 'basilisk';
  const v = view(g, { id: g.players[0].id, host: false }, 1, 1);
  assert.deepEqual(v.standardCounts, {
    townsfolk: 3,
    outsider: 0,
    traveler: 0,
    minion: 1,
    demon: 1,
  });
  assert.ok(v.players.every((p) => !('role' in p)));
});
void test('Storyteller can publish and reset a custom role distribution', () => {
  const g = setup();
  const player = { id: g.players[0].id, host: false };
  const counts = {
    townsfolk: 2,
    outsider: 0,
    traveler: 1,
    minion: 1,
    demon: 1,
  };
  const control = view(g, host, 1, 1).controls.find(
    (c) => c.action === 'setRoleDistribution',
  );
  assert.deepEqual(
    control?.fields
      .filter((field) => field.type !== 'hidden')
      .map((field) => field.key),
    ['townsfolk', 'cursed', 'traveler', 'minion', 'demon'],
  );
  assert.throws(
    () => execute(g, player, { action: 'setRoleDistribution', ...counts }, 2),
    /Storyteller/,
  );
  assert.throws(
    () =>
      execute(
        g,
        host,
        { action: 'setRoleDistribution', ...counts, demon: 2 },
        2,
      ),
    /add up/,
  );
  execute(g, host, { action: 'setRoleDistribution', ...counts }, 3);
  const publicView = view(g, player, 2, 3);
  assert.deepEqual(publicView.roleDistribution, counts);
  assert.equal(publicView.customRoleDistribution, true);
  assert.ok(publicView.players.every((seat) => !('role' in seat)));
  assert.deepEqual(savedGame(JSON.stringify(g)).roleDistribution, counts);
  dealRoles(g, 3);
  // FEAR-34: only the Traveler's target or ward is left to choose.
  assert.ok(
    setupIssues(g).every((issue) =>
      /^Choose a (target|ward) for |Detective’s Sinful Villager/.test(issue),
    ),
  );
  execute(g, host, { action: 'resetRoleDistribution' }, 4);
  assert.equal(view(g, player, 3, 4).customRoleDistribution, false);
  assert.deepEqual(
    view(g, player, 3, 4).roleDistribution,
    view(g, player, 3, 4).standardCounts,
  );
});
void test('custom Divine Celestials distribution controls random deals', () => {
  const g = newGame('MOON', 'Host');
  g.script = 'holyMoonStars';
  g.players = Array.from({ length: 6 }, (_, index) =>
    newPlayer(`Player ${index + 1}`, index + 1),
  );
  // FEAR-88: Divine Celestials has no Fools; curses replace them.
  const counts = {
    townsfolk: 3,
    outsider: 0,
    traveler: 0,
    minion: 2,
    demon: 1,
  };
  execute(
    g,
    host,
    { action: 'setRoleDistribution', ...counts, outsider: 1, cursed: 0 },
    1,
  );
  execute(g, host, { action: 'randomAssign' }, 2);
  // A random deal may include the Guardian Angel, whose ward is a pick.
  assert.deepEqual(
    setupIssues(g).filter((i) => !i.startsWith('Choose a ward for ')),
    [],
  );
  assert.deepEqual(
    g.players.filter((p) => role(p.role)?.team === 'outsider'),
    [],
  );
  assert.deepEqual(
    view(g, { id: g.players[0].id, host: false }, 1, 2).roleDistribution,
    counts,
  );
});
void test('Storyteller sees the standard rules override when starting the night', () => {
  const g = setup();
  g.players[2].role = g.players[2].shown = 'executioner';
  const start = view(g, host, 1, 1).controls.find((c) => c.action === 'start');
  assert.ok(
    start?.fields.some(
      (field) => field.key === 'override' && field.type === 'checkbox',
    ),
  );
  assert.throws(
    () => execute(g, host, { action: 'start' }, 2),
    /Storyteller override/,
  );
  // FEAR-65: the override never skips a required pick.
  assert.throws(
    () => execute(g, host, { action: 'start', override: true }, 3),
    /required pick before dealing roles: judge’s Executioner target/,
  );
  // It does unlock a soft rule: the Horror as the Executioner's target.
  execute(
    g,
    host,
    {
      action: 'start',
      override: true,
      ['charge_' + g.players[2].id]: g.players[4].id,
    },
    3,
  );
  assert.equal(g.phase, 'night');
  assert.equal(g.players[2].charge, g.players[4].id);
});
void test('nomination lists exclude dead and used nominators and previously nominated targets', () => {
  const g = setup();
  g.phase = 'nomination';
  g.players[0].alive = false;
  g.nominators = [g.players[1].id];
  g.nominees = [g.players[2].id];
  const c = view(g, host, 1, 1).controls.find((c) => c.action === 'nominate')!;
  assert.equal(c.fields.find((f) => f.key === 'by')?.options?.length, 3);
  assert.ok(
    !c.fields
      .find((f) => f.key === 'target')
      ?.options?.some((o) => o.value === g.players[2].id),
  );
});

void test('role scripts are public, host-only, lobby-only, and need characters from the selected script', () => {
  const g = setup();
  const player = { id: g.players[0].id, host: false };
  assert.equal(view(g, player, 1, 1).scriptName, 'Horrors of Fearville');
  assert.throws(
    () =>
      execute(g, player, { action: 'setScript', script: 'holyMoonStars' }, 2),
    /Storyteller/,
  );
  assert.throws(
    () => execute(g, host, { action: 'setScript', script: 'invalid' }, 2),
    /valid role script/,
  );
  execute(g, host, { action: 'setScript', script: 'holyMoonStars' }, 3);
  const v = view(g, player, 2, 3);
  assert.equal(v.scriptName, 'Divine Celestials');
  assert.ok(
    ['start', 'randomAssign'].every((action) =>
      view(g, host, 2, 3).controls.some((c) => c.action === action),
    ),
  );
  // Retired characters cannot start a Divine Celestials game, even with an override.
  assert.throws(
    () =>
      execute(
        g,
        host,
        { action: 'start', override: true, reason: 'Test override' },
        4,
      ),
    /from this script/,
  );
  execute(g, host, { action: 'setScript', script: 'horrors' }, 5);
  assert.equal(
    view(g, host, 3, 5).controls.filter((c) => c.action === 'setScript').length,
    1,
  );
  g.phase = 'night';
  assert.throws(
    () => execute(g, host, { action: 'setScript', script: 'holyMoonStars' }, 6),
    /before starting/,
  );
});
