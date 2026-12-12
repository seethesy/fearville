import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, newPlayer } from '../lib/game/types.ts';
import { execute } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { startForm, storytellerPicks } from './setup-picks.ts';
const host = { id: 'host', host: true };
void test('new tables use requested default phase times and 30-second Add Time', () => {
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
    30,
  );
});
function lobby(count = 7) {
  const g = newGame('ASSIGN', 'Host');
  g.players = Array.from({ length: count }, (_, i) =>
    newPlayer('Player ' + i, i + 1),
  );
  return g;
}
void test('preview and commit assign identical roles; a new deal rotates the seed', () => {
  const g = lobby();
  const original = structuredClone(g);
  const preview = structuredClone(g);
  const description = execute(preview, host, { action: 'randomAssign' }, 100);
  assert.deepEqual(g, original);
  assert.equal(execute(g, host, { action: 'randomAssign' }, 101), description);
  assert.deepEqual(g.players, preview.players);
  assert.deepEqual(g.bluffs, preview.bluffs);
  assert.equal(g.redHerring, preview.redHerring);
  assert.notEqual(g.assignmentSeed, original.assignmentSeed);
  execute(g, host, { action: 'undo' }, 102);
  assert.deepEqual(g.players, original.players);
  assert.equal(g.assignmentSeed, original.assignmentSeed);
});
void test('manual assignment works before and after random assignment without revealing roles', () => {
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
  execute(g, host, { action: 'randomAssign' }, 101);
  execute(g, host, { ...edit, role: 'drunk', shown: 'watchman' }, 102);
  assert.equal(p.role, 'drunk');
  assert.equal(p.shown, 'watchman');
  assert.equal(g.messages.length, 0);
  const v = view(g, { id: p.id, host: false }, 1, 103);
  assert.equal(v.character, null);
  assert.ok(v.players.every((p) => !('role' in p)));
  assert.ok(
    !v.controls.some((c) => ['randomAssign', 'edit'].includes(c.action)),
  );
  assert.ok(
    view(g, host, 1, 103).controls.some((c) => c.action === 'randomAssign'),
  );
});
void test('only the Storyteller may randomize, only in a supported lobby', () => {
  const g = lobby();
  assert.throws(
    () =>
      execute(
        g,
        { id: g.players[0].id, host: false },
        { action: 'randomAssign' },
        100,
      ),
    /Storyteller/,
  );
  // Standard Horrors of Fearville deals 5–10 (FEAR-35).
  for (const count of [0, 4, 11])
    assert.throws(
      () => execute(lobby(count), host, { action: 'randomAssign' }, 100),
      /5–10/,
    );
  execute(g, host, { action: 'randomAssign' }, 100);
  execute(g, host, { ...storytellerPicks(g), action: 'start' }, 101);
  assert.throws(
    () => execute(g, host, { action: 'randomAssign' }, 102),
    /lobby/,
  );
});
void test('older lobbies without a saved seed still have stable previews', () => {
  const g = lobby();
  delete g.assignmentSeed;
  assert.equal(
    execute(structuredClone(g), host, { action: 'randomAssign' }, 100),
    execute(structuredClone(g), host, { action: 'randomAssign' }, 101),
  );
});
void test('a random deal leaves every Storyteller pick empty in both scripts', () => {
  const seen = new Set<string>();
  for (const script of ['horrorsPlus', 'holyMoonStars'] as const)
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
      const g = lobby(9);
      g.script = script;
      g.assignmentSeed = seed;
      if (script === 'horrorsPlus')
        g.roleDistribution = {
          townsfolk: 5,
          outsider: 0,
          traveler: 2,
          minion: 1,
          demon: 1,
        };
      // Roles are still dealt at random; the picks are not.
      const summary = execute(g, host, { action: 'randomAssign' }, 100)!;
      assert.deepEqual(g.bluffs, [], script);
      assert.match(summary, /\nStill to choose: Horror masks/);
      assert.doesNotMatch(summary, /\nHorror masks:/);
      const charged = g.players.filter((p) =>
        ['executioner', 'guardian'].includes(p.role),
      );
      if (script === 'holyMoonStars') assert.equal(charged.length, 0);
      for (const p of charged) {
        seen.add(p.role);
        assert.equal(p.charge, undefined);
        assert.match(
          summary,
          new RegExp(
            `${p.name}’s ${p.role === 'executioner' ? 'Executioner target' : 'Guardian ward'}`,
          ),
        );
      }
      const form = startForm(g).fields;
      assert.ok(
        form
          .filter((f) => /^(bluff|charge_)/.test(f.key))
          .every((f) => f.value === ''),
        `${script}: no bluff, target or ward is preselected`,
      );
      // AC4: a 7+ player game can't start until the bluffs are chosen.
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
  execute(g, host, { action: 'randomAssign' }, 100);
  // A random deal may include the Guardian Angel, whose ward is also a pick.
  const issues = view(g, host, 1, 1).issues.filter(
    (i) => !i.startsWith('Choose a ward for '),
  );
  assert.deepEqual(issues, [
    'Place exactly 1 curse on different Villagers (0 placed).',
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
