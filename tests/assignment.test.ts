import test from 'node:test';
import assert from 'node:assert/strict';
import { cursedCount, newGame, newPlayer } from '../lib/game/types.ts';
import { execute } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import {
  dealRoles,
  randomizeRoles,
  startForm,
  storytellerPicks,
} from './setup-picks.ts';
import { rosterRoleSet } from '../lib/staging/role-set.ts';
const host = { id: 'host', host: true };
void test('new tables use requested default phase times and a clock that moves by 15 seconds', () => {
  const g = lobby();
  assert.deepEqual(g.timers, {
    nightChoice: 60,
    discovery: 180,
    discussion: 120,
    nomination: 60,
    defense: 60,
    voting: 60,
  });
  g.phase = 'discussion';
  assert.equal(
    view(g, host, 1, 1).controls.find((c) => c.action === 'extend')?.fields[0]
      .value,
    15,
  );
});
function lobby(count = 7) {
  const g = newGame('ASSIGN', 'Host');
  g.players = Array.from({ length: count }, (_, i) =>
    newPlayer('Player ' + i, i + 1),
  );
  return g;
}
// Horrors of Fearville tables get a role set (a preset or the
// Storyteller's own), then the Storyteller places each role on a seat.
const standardCountsOf = (g: ReturnType<typeof lobby>) =>
  view(g, host, 1, 1).standardCounts!;
function withRoleSet(g = lobby()) {
  execute(
    g,
    host,
    {
      action: 'setRoleSet',
      ...rosterRoleSet(g.script, standardCountsOf(g)),
    },
    90,
  );
  return g;
}
void test('roles are never placed at random: shuffleRoles is refused and not offered', () => {
  const g = withRoleSet();
  const before = structuredClone(g);
  assert.ok(
    !view(g, host, 1, 100).controls.some((c) => c.action === 'shuffleRoles'),
  );
  assert.throws(
    () => execute(g, host, { action: 'shuffleRoles' }, 100),
    /never placed at random\. Place each role on a seat in the Seats step/,
  );
  assert.deepEqual(g.players, before.players);
});
void test('manual assignment works before and after placing the role set without revealing roles', () => {
  const g = lobby();
  const p = g.players[0];
  const edit = {
    action: 'edit',
    player: p.id,
    name: p.name,
    seat: 1,
    role: 'carpenter',
    alive: true,
    ghost: true,
  };
  execute(g, host, edit, 100);
  assert.equal(p.role, 'carpenter');
  dealRoles(g, 101);
  execute(g, host, { ...edit, role: 'drunk', shown: 'watchman' }, 102);
  assert.equal(p.role, 'drunk');
  assert.equal(p.shown, 'watchman');
  assert.equal(g.messages.length, 0);
  const v = view(g, { id: p.id, host: false }, 1, 103);
  assert.equal(v.character, null);
  assert.equal(v.roleSet, null);
  assert.ok(v.players.every((p) => !('role' in p)));
  assert.ok(
    !v.controls.some((c) =>
      ['randomAssign', 'shuffleRoles', 'edit'].includes(c.action),
    ),
  );
  assert.ok(
    !view(g, host, 1, 103).controls.some((c) => c.action === 'shuffleRoles'),
  );
});
void test('only the Storyteller sets and places roles, only in a supported lobby', () => {
  const g = withRoleSet();
  for (const action of ['setRoleSet', 'choosePreset', 'assignRole'])
    assert.throws(
      () =>
        execute(
          g,
          { id: g.players[0].id, host: false },
          { action, player: g.players[0].id, role: 'doctor' },
          100,
        ),
      /Storyteller/,
    );
  // No script deals roles at random, and no lobby offers it.
  for (const script of [
    'horrors',
    'horrorsPlus',
    'holyMoonStars',
    'celestialsPlus',
  ] as const) {
    const table = lobby(8);
    table.script = script;
    assert.throws(
      () => execute(table, host, { action: 'randomAssign' }, 100),
      /never placed at random/,
      script,
    );
    assert.ok(
      table.players.every((p) => !p.role),
      script,
    );
    assert.ok(
      !view(table, host, 1, 1).controls.some((c) =>
        ['randomAssign', 'shuffleRoles'].includes(c.action),
      ),
      script,
    );
  }
  // Standard Horrors of Fearville deals 5–10.
  for (const [count, text] of [
    [4, /5–10/],
    [11, /Switch to Horrors of Fearville Plus/],
  ] as const) {
    const checks = view(lobby(count), host, 1, 1).setupChecks ?? [];
    assert.ok(
      checks.some((c) => c.step === 'roles' && text.test(c.text)),
      `${count} players`,
    );
  }
  dealRoles(g, 100);
  execute(g, host, { ...storytellerPicks(g), action: 'start' }, 101);
  assert.throws(
    () =>
      execute(
        g,
        host,
        { action: 'assignRole', player: g.players[0].id, role: 'doctor' },
        102,
      ),
    /lobby/,
  );
});
void test('a deal leaves every Storyteller pick empty in both scripts', () => {
  const seen = new Set<string>();
  for (const script of ['horrorsPlus', 'holyMoonStars'] as const)
    for (let k = 0; k < 6; k++) {
      const g = lobby(9);
      g.script = script;
      if (script === 'horrorsPlus')
        g.roleDistribution = {
          townsfolk: 5,
          outsider: 0,
          traveler: 2,
          minion: 1,
          demon: 1,
        };
      // Both scripts place a fixed role set. Neither fills in a pick.
      dealRoles(g, 100, k);
      assert.deepEqual(g.bluffs, [], script);
      const charged = g.players.filter((p) =>
        ['executioner', 'guardian'].includes(p.role),
      );
      if (script === 'holyMoonStars') assert.equal(charged.length, 0);
      for (const p of charged) {
        seen.add(p.role);
        assert.equal(p.charge, undefined);
      }
      const form = startForm(g).fields;
      assert.ok(
        form
          .filter((f) => /^(bluff|charge_)/.test(f.key))
          .every((f) => f.value === ''),
        `${script}: no bluff, target or ward is preselected`,
      );
      // A 7+ player game can't start until the bluffs are chosen.
      assert.ok(view(g, host, 1, 1).issues.some((i) => /Horror masks/.test(i)));
      assert.throws(
        () => execute(g, host, { action: 'start' }, 101),
        /Horror masks/,
      );
      execute(g, host, { ...storytellerPicks(g), action: 'start' }, 102);
      assert.equal(g.phase, 'night');
      assert.equal(g.bluffs.length, 3);
    }
  assert.deepEqual([...seen].sort(), ['executioner', 'guardian']);
});
void test('a 7-player Divine Celestials game needs the Storyteller’s curse and Horror masks', () => {
  const g = lobby(7);
  g.script = 'holyMoonStars';
  randomizeRoles(g, 100, 'seven');
  const curses = cursedCount(g);
  // A random set may include the Star-crossed, whose lover is also a pick.
  const issues = view(g, host, 1, 1).issues.filter(
    (i) => !/^Choose a (ward|lover) for /.test(i),
  );
  assert.deepEqual(issues, [
    `Place exactly ${curses} curse${curses === 1 ? '' : 's'} on different Villagers (0 placed).`,
    'Choose three distinct, out-of-play good characters as Horror masks.',
  ]);
  assert.throws(
    () => execute(g, host, { action: 'start' }, 101),
    /Horror masks/,
  );
  const picks = storytellerPicks(g);
  execute(g, host, { ...picks, action: 'start' }, 102);
  assert.deepEqual(g.bluffs, [picks.bluff1, picks.bluff2, picks.bluff3]);
});
