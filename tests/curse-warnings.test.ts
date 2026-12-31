// Curses that suit a Divine Celestials role badly: which pairs the Storyteller
// is warned about, that the table starts all the same, and that nobody else is
// ever sent a warning.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURSES,
  FIRST_NIGHTS,
  SECOND_ROLES,
  curseKey,
  cursedCount,
  newGame,
  newPlayer,
  ownCurses,
  scriptRoles,
  takeCurses,
  type Curse,
  type Game,
  type RoleScript,
} from '../lib/game/types.ts';
import { execute, setupChecks } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { placeRoleSet, storytellerPicks } from './setup-picks.ts';

const host = { id: 'host', host: true };
const HOLE =
  'The Black Hole already makes Villagers Sinful. One more leaves Good with little to trust.';
const KNOWS =
  'They will see at once that nothing happened, so they will know they are Drunk.';
const LOSES =
  'This ability doesn’t work every night, so changing roles would lose it.';
const NAMES = 'Their first choice names the role at once.';
const WARNED: Partial<Record<Curse, Record<string, string>>> = {
  drunk: { polestar: KNOWS, amaterasu: KNOWS },
  fractured: Object.fromEntries(
    [
      'celestial',
      'starcrossed',
      'redtulip',
      'aurora',
      'astronaut',
      'asterism',
      'stargazer',
    ].map((id) => [id, LOSES]),
  ),
  amnesiac: { oracle: NAMES, prophet: NAMES, amaterasu: NAMES },
};
const VILLAGERS = scriptRoles('celestialsPlus')
  .filter((r) => r.team === 'townsfolk')
  .map((r) => r.id);

/** What the Storyteller's page finds for this curse on this role. */
const warned = (g: Game, curse: string, role: string) =>
  (view(g, host, 1, 1).curseWarnings ?? [])
    .filter((w) => w.curse === curse && (w.role ?? role) === role)
    .map((w) => w.text);

/** Ten players of the Plus version with this role in seat 1 and this curse
 * on it, and every other curse the table asks for on the next Villagers. */
function table(role: string, curse: Curse, haunt = 'astrophage') {
  const g = newGame('WARN', 'Host');
  g.script = 'celestialsPlus';
  g.players = Array.from({ length: 10 }, (_, i) =>
    newPlayer('P' + (i + 1), i + 1),
  );
  const others = [
    'halo',
    'insomniac',
    'comet',
    'priest',
    'quasar',
    'gravedigger',
    'stargazer',
  ];
  const roles = [
    role,
    ...others.filter((r) => r !== role).slice(0, 6),
    'loki',
    haunt,
    'grimreaper',
  ];
  execute(g, host, { action: 'setRoleSet', roles, curses: [curse] }, 1);
  const curses = takeCurses(
    [curse, ...CURSES.map((c) => c.id).filter((c) => c !== curse)],
    ownCurses(g),
    cursedCount(g),
  );
  execute(g, host, { action: 'setRoleSet', roles, curses }, 1);
  placeRoleSet(g, 1);
  execute(
    g,
    host,
    {
      action: 'saveSetup',
      ...Object.fromEntries(
        curses.map((c, i) => [curseKey(c, 0), g.players[i].id]),
      ),
      ...(curses.includes('fractured') && {
        [SECOND_ROLES[0]]: 'astrologist',
        [FIRST_NIGHTS[0]]: roles[curses.indexOf('fractured')],
      }),
    },
    1,
  );
  assert.equal(g.players[0].curse, curse);
  return g;
}

void test('each pair is warned about where it is placed, and the game starts', () => {
  const pairs = Object.entries(WARNED).flatMap(([curse, roles]) =>
    Object.entries(roles).map(([role, text]) => ({ curse, role, text })),
  );
  assert.equal(pairs.length, 12);
  pairs.push({ curse: 'sinful', role: 'halo', text: HOLE });
  for (const { curse, role, text } of pairs) {
    const at = `${curse} ${role}`;
    const g = table(
      role,
      curse as Curse,
      curse === 'sinful' ? 'blackhole' : undefined,
    );
    assert.deepEqual(warned(g, curse, role), [text], at);
    const picks = storytellerPicks(g);
    // No check mentions it, and no override is needed.
    assert.deepEqual(setupChecks(g), [], at);
    execute(g, host, { action: 'start', ...picks }, 2);
    assert.notEqual(g.phase, 'lobby', at);
    assert.deepEqual(warned(g, curse, role), [text], at);
    for (const p of [...g.players, { id: 'guest' }]) {
      const page = JSON.stringify(view(g, { id: p.id, host: false }, 1, 2));
      assert.ok(!page.includes(text) && !page.includes('curseWarnings'), at);
    }
    // It goes with the curse or the role: neither half is warned about alone.
    assert.deepEqual(warned(g, 'vengeful', role), [], at);
  }
});

void test('no other pair is warned about', () => {
  const g = table('halo', 'vengeful');
  for (const { id: curse } of CURSES)
    for (const role of VILLAGERS)
      assert.deepEqual(
        warned(g, curse, role),
        [WARNED[curse]?.[role] ?? []].flat(),
        `${curse} ${role}`,
      );
});

void test('Sinful is warned about on every Villager only while a Black Hole is in the game', () => {
  const g = table('halo', 'sinful');
  const both = () => VILLAGERS.map((role) => warned(g, 'sinful', role));
  assert.ok(both().every((w) => !w.length));
  const swap = (from: string, to: string) =>
    execute(
      g,
      host,
      {
        action: 'setRoleSet',
        roles: g.roleSet!.roles.map((r) => (r === from ? to : r)),
        curses: g.roleSet!.curses,
      },
      2,
    );
  // In the role set and not yet on a seat.
  swap('astrophage', 'blackhole');
  assert.ok(!g.players.some((p) => p.role === 'blackhole'));
  for (const w of both()) assert.deepEqual(w, [HOLE]);
  placeRoleSet(g, 2);
  for (const w of both()) assert.deepEqual(w, [HOLE]);
  swap('blackhole', 'astrophage');
  assert.ok(both().every((w) => !w.length));
});

void test('Horrors of Fearville has no warnings', () => {
  for (const script of ['horrors', 'horrorsPlus'] as RoleScript[]) {
    const g = newGame('WARN', 'Host');
    g.script = script;
    assert.equal(view(g, host, 1, 1).curseWarnings, undefined);
  }
});
