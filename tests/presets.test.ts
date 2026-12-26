// Every role preset fits its version and player count, and is
// Balanced under the team strength verdict.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROLE_PRESETS,
  presetsFor,
  presetById,
} from '../lib/game/hof/presets.ts';
import { teamStrength, BALANCE_MARGIN } from '../lib/game/hof/strength.ts';
import {
  CURSES,
  HOF_COUNTS,
  newGame,
  newPlayer,
  role,
  scriptRoles,
  type RoleScript,
  type Team,
} from '../lib/game/types.ts';
import { execute } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { savedGame } from '../lib/game/saved-state.ts';
import { placeRoleSet, startForm, storytellerPicks } from './setup-picks.ts';

const COLUMNS: Team[] = ['townsfolk', 'traveler', 'minion', 'demon'];

void test('24 presets, three per Standard 8–10 and Plus 8–12 count', () => {
  assert.equal(ROLE_PRESETS.length, 24);
  assert.equal(new Set(ROLE_PRESETS.map((p) => p.id)).size, 24);
  for (const [script, from, to] of [
    ['horrors', 8, 10],
    ['horrorsPlus', 8, 12],
  ] as const)
    for (let n = 5; n <= 20; n++)
      assert.equal(
        presetsFor(script, n).length,
        n >= from && n <= to ? 3 : 0,
        `${script} ${n}`,
      );
  for (let n = 5; n <= 18; n++)
    assert.deepEqual(presetsFor('holyMoonStars', n), []);
  assert.deepEqual(
    presetsFor('horrors', 9).map((p) => p.name),
    ['Lanterns', 'Locked doors', 'Fear and fire'],
  );
  assert.deepEqual(
    presetsFor('horrorsPlus', 9).map((p) => p.name),
    ['Courthouse', 'Sanctuary', 'Haunted'],
  );
  assert.equal(presetById('horrors-9-fear-and-fire')?.name, 'Fear and fire');
});

for (const p of ROLE_PRESETS)
  void test(`${p.version} ${p.players} “${p.name}” is a valid, Balanced setup`, () => {
    const [villagers, cursed, travelers, haunts, horrors] =
      HOF_COUNTS[p.players];
    const team = (id: string) => role(id)?.team;
    const count = (t: Team) => p.roles.filter((id) => team(id) === t).length;
    assert.equal(p.roles.length, p.players, 'one role per seat');
    assert.deepEqual(
      COLUMNS.map(count),
      [villagers, travelers, haunts, horrors],
      'team counts match HOF_COUNTS',
    );
    const roster = scriptRoles(p.version).map((r) => r.id);
    for (const id of p.roles) assert.ok(roster.includes(id), `${id} in roster`);
    assert.equal(new Set(p.roles).size, p.roles.length, 'no duplicate roles');
    assert.equal(p.curses.length, cursed, 'curse count matches Cursed column');
    assert.equal(new Set(p.curses).size, p.curses.length, 'distinct curses');
    for (const c of p.curses)
      assert.ok(
        CURSES.some((k) => k.id === c),
        `${c} is a curse`,
      );
    const outOfPlay = scriptRoles(p.version).filter(
      (r) => r.team === 'townsfolk' && !p.roles.includes(r.id),
    );
    assert.ok(outOfPlay.length >= 3, 'three Villagers left for Horror masks');
    const strength = teamStrength({
      roles: [...p.roles],
      curses: [...p.curses],
      script: p.version,
      players: p.players,
    })!;
    assert.deepEqual(strength.unrated, []);
    assert.ok(
      Math.abs(strength.lean!) <= BALANCE_MARGIN,
      `lean ${strength.lean} within ±${BALANCE_MARGIN}`,
    );
    assert.equal(strength.verdict, 'Balanced');
  });

// ---- Engine: choosing, editing and shuffling a role set -------------------

const host = { id: 'host', host: true };
function lobby(script: RoleScript, n: number) {
  const g = newGame('PRESET', 'Host');
  g.script = script;
  g.players = Array.from({ length: n }, (_, i) =>
    newPlayer('P' + (i + 1), i + 1),
  );
  return g;
}
const FEAR_AND_FIRE = 'horrors-9-fear-and-fire';

void test('choosing Fear and fire sets the role set and curse, and no seat', () => {
  const g = lobby('horrors', 9);
  execute(g, host, { action: 'choosePreset', preset: FEAR_AND_FIRE }, 1);
  assert.deepEqual(g.roleSet, {
    preset: FEAR_AND_FIRE,
    roles: [
      'detective',
      'doctor',
      'judge',
      'apothecary',
      'mortician',
      'teacher',
      'executioner',
      'basilisk',
      'monster',
    ],
    curses: ['fractured'],
  });
  assert.ok(g.players.every((p) => !p.role && !p.curse && !p.charge));
  assert.deepEqual(g.bluffs, []);
  assert.equal(g.redHerring, '');
  const v = view(g, host, 1, 1);
  assert.equal(v.roleSet?.preset, FEAR_AND_FIRE);
  // Nothing places the set at random.
  assert.ok(
    !v.controls.some((c) =>
      ['shuffleRoles', 'randomAssign'].includes(c.action),
    ),
  );
  // Players never see the role set.
  const player = view(g, { id: g.players[0].id, host: false }, 1, 1);
  assert.equal(player.roleSet, null);
  assert.ok(!JSON.stringify(player).includes('fear-and-fire'));
});

void test('choosePreset accepts only a preset for this version and table size', () => {
  const g = lobby('horrors', 9);
  for (const preset of ['horrors-8-lanterns', 'horrorsPlus-9-haunted', 'nope'])
    assert.throws(
      () => execute(g, host, { action: 'choosePreset', preset }, 1),
      /Choose a preset for 9 players/,
    );
  assert.throws(
    () =>
      execute(
        g,
        { id: g.players[0].id, host: false },
        { action: 'choosePreset', preset: FEAR_AND_FIRE },
        1,
      ),
    /Storyteller/,
  );
  // Divine Celestials (both versions) has no presets.
  for (const script of ['holyMoonStars', 'celestialsPlus'] as const)
    assert.throws(
      () =>
        execute(
          lobby(script, 9),
          host,
          { action: 'choosePreset', preset: FEAR_AND_FIRE },
          1,
        ),
      /Divine Celestials has no role presets/,
      script,
    );
  g.roleDistribution = {
    townsfolk: 5,
    outsider: 0,
    traveler: 2,
    minion: 1,
    demon: 1,
  };
  assert.throws(
    () =>
      execute(g, host, { action: 'choosePreset', preset: FEAR_AND_FIRE }, 1),
    /standard role distribution/,
  );
  // Divine Celestials saves a role set by hand or with Randomize, and has
  // no random deal.
  const hms = lobby('holyMoonStars', 9);
  assert.ok(
    !view(hms, host, 1, 1).controls.some((c) => c.action === 'randomAssign'),
  );
  assert.throws(
    () => execute(hms, host, { action: 'randomAssign' }, 1),
    /never placed at random/,
  );
  assert.ok(hms.players.every((p) => !p.role));
});

void test('placing the role set puts each chosen role on one seat and nothing else', () => {
  const g = lobby('horrors', 9);
  execute(g, host, { action: 'choosePreset', preset: FEAR_AND_FIRE }, 1);
  g.bluffs = ['watchman', 'hoflibrarian', 'carpenter'];
  g.redHerring = g.players[2].id;
  const before = structuredClone(g);
  placeRoleSet(g, 2);
  assert.deepEqual(
    g.players.map((p) => p.role).sort(),
    [...g.roleSet!.roles].sort(),
  );
  for (const p of g.players) assert.equal(p.shown, p.role);
  // Only seat roles (and the Storyteller's log) change; a placed role
  // starts unimpaired.
  const strip = (x: typeof g) => ({
    ...x,
    players: x.players.map(
      ({ role: _r, shown: _s, drunk: _d, feared: _f, ...rest }) => rest,
    ),
    assignmentSeed: undefined,
    log: [],
    history: [],
    decisions: [],
  });
  assert.deepEqual(strip(g), strip(before));
  // The Storyteller can change any seat after.
  const seat = g.players[0];
  const old = seat.role;
  const outside = scriptRoles('horrors').find(
    (r) => r.team === role(old)!.team && !g.roleSet!.roles.includes(r.id),
  )!.id;
  execute(g, host, { action: 'assignRole', player: seat.id, role: outside }, 3);
  assert.equal(seat.role, outside);
  // The role set follows the seat: the new role replaces the old one.
  assert.ok(g.roleSet!.roles.includes(outside));
  assert.ok(!g.roleSet!.roles.includes(old));
  assert.equal(g.roleSet!.preset, undefined);
});

void test('Roles stays marked until the set fits; Seats until every role and curse is placed', () => {
  const g = lobby('horrors', 9);
  const marked = () =>
    new Set((view(g, host, 1, 1).setupChecks ?? []).map((c) => c.step));
  assert.ok(marked().has('roles'));
  execute(
    g,
    host,
    { action: 'setRoleSet', roles: ['doctor', 'monster'], curses: [] },
    2,
  );
  assert.ok(marked().has('roles'));
  execute(g, host, { action: 'choosePreset', preset: FEAR_AND_FIRE }, 3);
  assert.ok(!marked().has('roles'));
  assert.ok(marked().has('seats'));
  placeRoleSet(g, 4);
  // The Fractured curse is still to place, on a Villager.
  const seats = () =>
    (view(g, host, 1, 1).setupChecks ?? [])
      .filter((c) => c.step === 'seats')
      .map((c) => c.text);
  assert.deepEqual(seats(), [
    'Place exactly 1 curse on different Villagers (0 placed).',
  ]);
  const villager = g.players.find((p) => role(p.role)?.team === 'townsfolk')!;
  execute(
    g,
    host,
    { action: 'saveSetup', curse_fractured: villager.id, fracturedRole: '' },
    5,
  );
  assert.deepEqual(seats(), []);
  assert.ok(!marked().has('seats'));
  // A role set without the Cursed count's curses marks Roles.
  execute(
    g,
    host,
    { action: 'setRoleSet', roles: g.roleSet!.roles, curses: [] },
    6,
  );
  assert.ok(
    (view(g, host, 1, 1).setupChecks ?? []).some(
      (c) =>
        c.step === 'roles' &&
        c.text === 'Choose 1 curse for the role set (0 chosen).',
    ),
  );
});

void test('setRoleSet edits the set; seats outside it are cleared; a script change drops it', () => {
  const g = lobby('horrors', 9);
  execute(g, host, { action: 'choosePreset', preset: FEAR_AND_FIRE }, 1);
  placeRoleSet(g, 2);
  const preset = presetById(FEAR_AND_FIRE)!;
  // Same roles and curses, another order: still the preset.
  execute(
    g,
    host,
    {
      action: 'setRoleSet',
      roles: [...preset.roles].reverse(),
      curses: ['fractured'],
    },
    3,
  );
  assert.equal(g.roleSet!.preset, FEAR_AND_FIRE);
  const edited = preset.roles.map((id) => (id === 'judge' ? 'watchman' : id));
  execute(
    g,
    host,
    { action: 'setRoleSet', roles: edited, curses: ['drunk'] },
    4,
  );
  assert.equal(g.roleSet!.preset, undefined);
  assert.deepEqual(g.roleSet!.curses, ['drunk']);
  assert.ok(!g.players.some((p) => p.role === 'judge'));
  assert.equal(g.players.filter((p) => !p.role).length, 1);
  for (const bad of [
    { roles: ['doctor', 'doctor'], curses: [] },
    { roles: ['vigilante'], curses: [] },
    { roles: ['doctor'], curses: ['drunk', 'drunk'] },
    { roles: ['doctor'], curses: ['cursed'] },
  ])
    assert.throws(() => execute(g, host, { action: 'setRoleSet', ...bad }, 5));
  // It saves at every tap, so it may be short, too long or empty on the way:
  // Roles stays marked until it fits.
  const marked = () =>
    (view(g, host, 1, 1).setupChecks ?? []).some((c) => c.step === 'roles');
  const extra = [...edited, 'judge'];
  const set = (roles: string[], curses = ['drunk']) =>
    execute(g, host, { action: 'setRoleSet', roles, curses }, 5);
  set(extra);
  assert.equal(g.roleSet!.roles.length, 10);
  for (const p of g.players)
    if (!p.role)
      execute(
        g,
        host,
        { action: 'assignRole', player: p.id, role: 'watchman' },
        5,
      );
  assert.ok(marked(), 'one character too many');
  set(edited);
  assert.ok(!marked());
  set([], []);
  assert.equal(g.roleSet, undefined);
  assert.ok(g.players.every((p) => !p.role && !p.curse));
  execute(g, host, { action: 'setScript', script: 'horrorsPlus' }, 6);
  assert.equal(g.roleSet, undefined);
});

void test('the Deal roles dialog lists only the role set’s curses, each required', () => {
  const g = lobby('horrors', 10);
  execute(
    g,
    host,
    { action: 'choosePreset', preset: 'horrors-10-fear-and-fire' },
    1,
  );
  placeRoleSet(g, 2);
  const curses = startForm(g).fields.filter((f) => f.key.startsWith('curse_'));
  assert.deepEqual(
    curses.map((f) => [f.key, f.required, f.value]),
    [
      ['curse_vengeful', true, ''],
      ['curse_sinful', true, ''],
    ],
  );
  // An edited set whose curses don't match the count offers every curse.
  execute(
    g,
    host,
    {
      action: 'setRoleSet',
      roles: g.roleSet!.roles,
      curses: ['drunk'],
    },
    3,
  );
  assert.equal(
    startForm(g).fields.filter((f) => f.key.startsWith('curse_')).length,
    CURSES.length,
  );
});

void test('choose a preset, place it, change one seat, then deal with the setup checks', () => {
  const g = lobby('horrorsPlus', 12);
  execute(
    g,
    host,
    { action: 'choosePreset', preset: 'horrorsPlus-12-courthouse' },
    1,
  );
  placeRoleSet(g, 2);
  const mayor = g.players.find((p) => p.role === 'mayor')!;
  execute(
    g,
    host,
    { action: 'assignRole', player: mayor.id, role: 'doctor' },
    3,
  );
  // The required setup picks, curses and masks are still required.
  assert.throws(() => execute(g, host, { action: 'start' }, 4), /curse|mask/i);
  assert.throws(
    () => execute(g, host, { action: 'start', override: true }, 4),
    /curse|mask|Choose/i,
  );
  const picks = storytellerPicks(g);
  execute(g, host, { ...picks, action: 'start' }, 5);
  assert.equal(g.phase, 'night');
  assert.deepEqual(
    g.players.flatMap((p) => (p.curse ? [p.curse] : [])).sort(),
    ['amnesiac', 'vengeful'],
  );
  assert.ok(g.players.some((p) => p.role === 'doctor'));
});

void test('saved tables load with and without a role set', () => {
  const g = lobby('horrors', 9);
  assert.equal(savedGame(JSON.stringify(g)).roleSet, undefined);
  execute(g, host, { action: 'choosePreset', preset: FEAR_AND_FIRE }, 1);
  assert.deepEqual(savedGame(JSON.stringify(g)).roleSet, g.roleSet);
});
