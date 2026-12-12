// FEAR-64 AC4: every role preset fits its version and player count, and is
// Balanced under the FEAR-63 verdict.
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
  type Team,
} from '../lib/game/types.ts';
import { execute } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { savedGame } from '../lib/game/saved-state.ts';
import { startForm, storytellerPicks } from './setup-picks.ts';

const COLUMNS: Team[] = ['townsfolk', 'traveler', 'minion', 'demon'];

void test('AC4: 24 presets, three per Standard 8–10 and Plus 8–12 count', () => {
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
  void test(`AC4: ${p.version} ${p.players} “${p.name}” is a valid, Balanced setup`, () => {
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
function lobby(script: 'horrors' | 'horrorsPlus' | 'holyMoonStars', n: number) {
  const g = newGame('PRESET', 'Host');
  g.script = script;
  g.players = Array.from({ length: n }, (_, i) =>
    newPlayer('P' + (i + 1), i + 1),
  );
  return g;
}
const FEAR_AND_FIRE = 'horrors-9-fear-and-fire';

void test('AC2: choosing Fear and fire sets the role set and curse, and no seat', () => {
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
  assert.ok(v.controls.some((c) => c.action === 'shuffleRoles'));
  assert.ok(!v.controls.some((c) => c.action === 'randomAssign'));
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
  assert.throws(
    () =>
      execute(
        lobby('holyMoonStars', 9),
        host,
        { action: 'choosePreset', preset: FEAR_AND_FIRE },
        1,
      ),
    /no role presets/,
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
  // Holy Moon and Stars keeps its random deal (no presets yet).
  const hms = lobby('holyMoonStars', 9);
  assert.ok(
    view(hms, host, 1, 1).controls.some((c) => c.action === 'randomAssign'),
  );
  execute(hms, host, { action: 'randomAssign' }, 1);
  assert.ok(hms.players.every((p) => p.role));
});

void test('AC3: Shuffle onto seats places each chosen role on one seat and nothing else', () => {
  const g = lobby('horrors', 9);
  execute(g, host, { action: 'choosePreset', preset: FEAR_AND_FIRE }, 1);
  g.bluffs = ['watchman', 'hoflibrarian', 'carpenter'];
  g.redHerring = g.players[2].id;
  const before = structuredClone(g);
  execute(g, host, { action: 'shuffleRoles' }, 2);
  assert.deepEqual(
    g.players.map((p) => p.role).sort(),
    [...g.roleSet!.roles].sort(),
  );
  for (const p of g.players) assert.equal(p.shown, p.role);
  // Only seat roles (and the deal seed and the Storyteller's log) change.
  const strip = (x: typeof g) => ({
    ...x,
    players: x.players.map(({ role: _r, shown: _s, ...rest }) => rest),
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

void test('Shuffle onto seats needs a full role set that fits the table', () => {
  const g = lobby('horrors', 9);
  assert.throws(
    () => execute(g, host, { action: 'shuffleRoles' }, 1),
    /Choose a role preset or a role set/,
  );
  execute(
    g,
    host,
    { action: 'setRoleSet', roles: ['doctor', 'monster'], curses: [] },
    2,
  );
  assert.throws(
    () => execute(g, host, { action: 'shuffleRoles' }, 3),
    /2 roles for 9 players/,
  );
  const nine = [...presetById(FEAR_AND_FIRE)!.roles];
  nine[8] = 'wraith';
  nine[7] = 'monster';
  execute(g, host, { action: 'setRoleSet', roles: nine, curses: [] }, 4);
  assert.throws(
    () => execute(g, host, { action: 'shuffleRoles' }, 5),
    /The role set needs/,
  );
});

void test('setRoleSet edits the set; seats outside it are cleared; a script change drops it', () => {
  const g = lobby('horrors', 9);
  execute(g, host, { action: 'choosePreset', preset: FEAR_AND_FIRE }, 1);
  execute(g, host, { action: 'shuffleRoles' }, 2);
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
    { roles: [], curses: [] },
  ])
    assert.throws(() => execute(g, host, { action: 'setRoleSet', ...bad }, 5));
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
  execute(g, host, { action: 'shuffleRoles' }, 2);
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

void test('AC5: choose a preset, shuffle, change one seat, then deal with the setup checks', () => {
  const g = lobby('horrorsPlus', 12);
  execute(
    g,
    host,
    { action: 'choosePreset', preset: 'horrorsPlus-12-courthouse' },
    1,
  );
  execute(g, host, { action: 'shuffleRoles' }, 2);
  const mayor = g.players.find((p) => p.role === 'mayor')!;
  execute(
    g,
    host,
    { action: 'assignRole', player: mayor.id, role: 'doctor' },
    3,
  );
  // The FEAR-34 picks, curses and masks are still required.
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
