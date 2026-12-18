// Divine Celestials sets up like Horrors of Fearville: the Storyteller saves
// a role set (by hand or with Randomize), places each role and curse on a
// seat, makes the setup picks and starts. Nothing deals roles at random, and
// the first night runs as for any other setup.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cursedCount,
  newGame,
  newPlayer,
  setupCounts,
  type Game,
} from '../lib/game/types.ts';
import { execute, setupChecks, tasks } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { rosterRoleSet } from '../lib/staging/role-set.ts';
import { placeRoleSet, storytellerPicks } from './setup-picks.ts';

const host = { id: 'host', host: true };

function lobby(script: 'holyMoonStars' | 'celestialsPlus', n: number) {
  const g = newGame('CELESTIALS', 'Host');
  g.script = script;
  g.players = Array.from({ length: n }, (_, i) =>
    newPlayer('P' + (i + 1), i + 1),
  );
  return g;
}
const steps = (g: Game) => new Set(setupChecks(g).map((c) => c.step));

for (const [script, n] of [
  ['holyMoonStars', 7],
  ['holyMoonStars', 10],
  ['celestialsPlus', 12],
  ['celestialsPlus', 20],
] as const)
  void test(`${script} at ${n}: a role set the Storyteller places starts the first night`, () => {
    const g = lobby(script, n);
    let now = 1;
    // The Roles step: the counts this version needs for the table, and a
    // role set chosen by hand (the roster's first roles that fit).
    const counts = setupCounts(g)!;
    const v = view(g, host, 1, now);
    assert.deepEqual(v.roleDistribution, counts);
    assert.equal(v.cursedCount, cursedCount(g));
    assert.ok(steps(g).has('roles'));
    const set = rosterRoleSet(script, counts, 0, cursedCount(g));
    execute(g, host, { action: 'setRoleSet', ...set }, (now += 1));
    assert.deepEqual(view(g, host, 1, now).roleSet, {
      preset: null,
      roles: set.roles,
      curses: set.curses,
    });
    // Players never see the role set.
    assert.equal(
      view(g, { id: g.players[0].id, host: false }, 1, now).roleSet,
      null,
    );
    assert.ok(!steps(g).has('roles'), JSON.stringify(setupChecks(g)));
    // Saving it places nothing.
    assert.ok(g.players.every((p) => !p.role && !p.curse));

    // The Seats step: each role on a seat, then each curse on a Villager,
    // as the Seats step saves them.
    placeRoleSet(g, (now += 1));
    assert.deepEqual(
      g.players.map((p) => p.role).sort(),
      [...set.roles].sort(),
    );
    const picks = storytellerPicks(g);
    const curses = Object.fromEntries(
      Object.entries(picks).filter(([key]) => key.startsWith('curse_')),
    );
    if (set.curses.length)
      execute(g, host, { action: 'saveSetup', ...curses }, (now += 1));
    assert.ok(!steps(g).has('seats'), JSON.stringify(setupChecks(g)));

    // The Setup step: every remaining pick, then the first night.
    execute(
      g,
      host,
      {
        action: 'saveSetup',
        ...Object.fromEntries(
          Object.entries(picks).filter(([key]) =>
            /^(bluff\d|fracturedRole$|charge_)/.test(key),
          ),
        ),
      },
      (now += 1),
    );
    assert.deepEqual(setupChecks(g), []);
    execute(g, host, { action: 'start', confirmSetup: true }, (now += 1));
    assert.equal(g.phase, 'night');
    assert.equal(g.night, 1);
    // Night 1 has its tasks, among them the night's steps of roles on the
    // seats.
    const list = tasks(g);
    assert.ok(list.length > 0, 'night 1 tasks');
    assert.ok(
      list.some((t) => g.players.some((p) => p.role === t.role)),
      JSON.stringify(list.map((t) => t.role)),
    );
    assert.equal(
      g.players.filter((p) => p.curse).length,
      cursedCount(g),
      'curses placed',
    );
  });

void test('no Divine Celestials lobby offers or runs a random deal, and presets stay Horrors-only', () => {
  for (const script of ['holyMoonStars', 'celestialsPlus'] as const) {
    const g = lobby(script, 9);
    const controls = view(g, host, 1, 1).controls.map((c) => c.action);
    assert.ok(!controls.includes('randomAssign'), script);
    assert.throws(
      () => execute(g, host, { action: 'randomAssign' }, 2),
      /never placed at random/,
    );
    assert.throws(
      () => execute(g, host, { action: 'choosePreset', preset: 'x' }, 3),
      /Divine Celestials has no role presets/,
    );
    assert.ok(g.players.every((p) => !p.role));
  }
});
