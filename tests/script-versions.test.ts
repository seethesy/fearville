// FEAR-35: Horrors of Fearville Standard (5–10) and Plus (8–20) versions.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  role,
  HOF_ROLES,
  SCRIPTS,
  maxPlayers,
  minPlayers,
  scriptRoles,
  type Game,
  type RoleScript,
} from '../lib/game/types.ts';
import { execute } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { roleTips } from '../lib/game/role-tips.ts';
import { DEFAULT_FLAGS } from '../lib/flags/catalog.ts';
import { applyStartFlags } from '../lib/flags/game.ts';
import { storytellerPicks } from './setup-picks.ts';
import { savedGame } from '../lib/game/saved-state.ts';

const host = { id: 'host', host: true };
function table(script: RoleScript, n: number, seeded = true): Game {
  const g = newGame('SCRIPT', 'Host');
  g.script = script;
  g.players = Array.from({ length: n }, (_, i) =>
    newPlayer('P' + (i + 1), seeded ? i + 1 : 0),
  );
  return g;
}

void test('AC1: the lobby offers the four scripts and saves the choice', () => {
  assert.deepEqual(Object.keys(SCRIPTS), [
    'horrors',
    'horrorsPlus',
    'holyMoonStars',
    'celestialsPlus',
  ]);
  const g = table('horrors', 8);
  const control = view(g, host, 1, 1).controls.find(
    (c) => c.action === 'setScript',
  )!;
  assert.deepEqual(
    control.fields[0].options!.map((o) => o.label),
    [
      'Horrors of Fearville (5–10)',
      'Horrors of Fearville Plus (8–20)',
      'Divine Celestials (5–10)',
      'Divine Celestials Plus (8–20)',
    ],
  );
  execute(g, host, { action: 'setScript', script: 'horrorsPlus' }, 2);
  assert.equal(g.script, 'horrorsPlus');
  assert.equal(view(g, host, 1, 3).scriptName, 'Horrors of Fearville Plus');
  assert.throws(
    () => execute(g, host, { action: 'setScript', script: 'horrorsDeluxe' }, 4),
    /valid role script/,
  );
});

void test('AC2: an 11th player can’t sit at Standard, nor a 21st at Plus', () => {
  assert.equal(maxPlayers('horrors'), 10);
  assert.equal(maxPlayers('horrorsPlus'), 20);
  for (const [script, cap] of [
    ['horrors', 10],
    ['horrorsPlus', 20],
  ] as const) {
    const g = table(script, cap + 1, false);
    g.sandbox = true;
    g.players.pop();
    const extra = g.players.at(-1)!;
    // Seats run 1..cap; seat cap + 1 does not exist.
    execute(
      g,
      { id: extra.id, host: false },
      { action: 'claimSeat', seat: cap },
      1,
    );
    assert.throws(
      () =>
        execute(
          g,
          { id: g.players[0].id, host: false },
          { action: 'claimSeat', seat: cap + 1 },
          2,
        ),
      /valid seat/,
    );
    assert.throws(
      () => execute(g, host, { action: 'addDummy', name: 'One too many' }, 3),
      new RegExp(
        `This table is full: ${SCRIPTS[script]} seats up to ${cap} players`,
      ),
    );
  }
});

void test('AC3: a Standard deal never includes a Plus-only role; Plus can deal any Horrors role', () => {
  const plusOnly = HOF_ROLES.filter((r) => r.plus).map((r) => r.id);
  // FEAR-38 retired the Bodyguard, Psychic, Sheriff and Researcher.
  // FEAR-40 to 43 added the Plus roster.
  assert.deepEqual(plusOnly.sort(), [
    'bodydouble',
    'exorcist',
    'ghoul',
    'guardian',
    'hexer',
    'hofmedium',
    'juror',
    'magistrate',
    'mayor',
    'pastor',
    'succubus',
    'vigilante',
  ]);
  assert.ok(scriptRoles('horrors').every((r) => !r.plus));
  assert.equal(scriptRoles('horrorsPlus').length, HOF_ROLES.length);
  const seenPlus = new Set<string>();
  for (let n = 5; n <= 10; n++)
    for (let k = 0; k < 12; k++) {
      const g = table('horrors', n);
      g.assignmentSeed = `std-${n}-${k}`;
      execute(g, host, { action: 'randomAssign' }, 1);
      assert.ok(
        g.players.every((p) => !role(p.role)!.plus),
        `${n} players`,
      );
    }
  for (let n = 8; n <= 20; n++)
    for (let k = 0; k < 6; k++) {
      const g = table('horrorsPlus', n);
      g.assignmentSeed = `plus-${n}-${k}`;
      execute(g, host, { action: 'randomAssign' }, 1);
      for (const p of g.players) if (role(p.role)!.plus) seenPlus.add(p.role);
    }
  assert.deepEqual([...seenPlus].sort(), plusOnly.sort());
  // A Plus-only role can't be assigned at a Standard table.
  const g = table('horrors', 8);
  assert.throws(
    () =>
      execute(
        g,
        host,
        { action: 'assignRole', player: g.players[0].id, role: 'vigilante' },
        1,
      ),
    /this script/,
  );
  // One left over from Plus shows as a setup issue.
  g.script = 'horrorsPlus';
  execute(
    g,
    host,
    { action: 'assignRole', player: g.players[0].id, role: 'vigilante' },
    2,
  );
  g.script = 'horrors';
  assert.ok(
    view(g, host, 1, 3).issues.some((i) =>
      /Vigilante is a Horrors of Fearville Plus role/.test(i),
    ),
  );
});

void test('AC4: with 12 seated, switching to Standard is refused with a message', () => {
  const g = table('horrorsPlus', 12);
  assert.throws(
    () => execute(g, host, { action: 'setScript', script: 'horrors' }, 1),
    /Horrors of Fearville seats at most 10 players, and 12 are at the table/,
  );
  assert.equal(g.script, 'horrorsPlus');
  // A Standard lobby saved before the split with 12 players is told to switch.
  const old = table('horrors', 12);
  assert.throws(
    () => execute(old, host, { action: 'start', override: true }, 1),
    /Horrors of Fearville seats up to 10 players\. Switch to Horrors of Fearville Plus to play with 12\./,
  );
  // Divine Celestials Standard refuses 12 as well; its Plus seats them (FEAR-96).
  assert.throws(
    () => execute(g, host, { action: 'setScript', script: 'holyMoonStars' }, 2),
    /Divine Celestials seats at most 10 players, and 12 are at the table/,
  );
  execute(g, host, { action: 'setScript', script: 'celestialsPlus' }, 3);
  assert.equal(g.script, 'celestialsPlus');
});

void test('AC5: Plus deals and starts every table size from 8 to 18; Plus refuses below 8', () => {
  for (let n = 8; n <= 18; n++) {
    const g = table('horrorsPlus', n);
    g.assignmentSeed = `ac5-${n}`;
    execute(g, host, { action: 'randomAssign' }, 1);
    execute(g, host, { ...storytellerPicks(g), action: 'start' }, 2);
    assert.equal(g.phase, 'night', `${n} players`);
    // Plus shares the Horrors tips catalog.
    const p = g.players[0];
    assert.deepEqual(
      view(g, { id: p.id, host: false }, 1, 3).character?.tips?.slice(
        0,
        roleTips('horrors', p.role).length,
      ),
      roleTips('horrors', p.role),
    );
  }
  const small = table('horrorsPlus', 7);
  assert.throws(
    () => execute(small, host, { action: 'randomAssign' }, 1),
    /Join 8–20 players/,
  );
});

// FEAR-42/43: the Succubus and Hexer give Plus five Haunts, so 19 and 20 deal.
void test('Plus at 19 or 20 players deals four Haunts and starts', () => {
  for (const n of [19, 20]) {
    const g = table('horrorsPlus', n);
    g.assignmentSeed = `big-${n}`;
    execute(g, host, { action: 'randomAssign' }, 1);
    assert.equal(
      g.players.filter((p) => role(p.role)!.team === 'minion').length,
      4,
    );
    assert.ok(!view(g, host, 1, 1).issues.some((i) => /has only/.test(i)));
    execute(g, host, { ...storytellerPicks(g), action: 'start' }, 2);
    assert.equal(g.phase, 'night', `${n} players`);
  }
});

void test('a custom distribution with more Haunts than the script has still says so', () => {
  const g = table('horrors', 10);
  g.roleDistribution = {
    townsfolk: 5,
    outsider: 0,
    traveler: 0,
    minion: 4,
    demon: 1,
  };
  assert.ok(
    view(g, host, 1, 1).issues.some((i) =>
      /has only 3 Haunts, and a 10-player table needs 4/.test(i),
    ),
  );
});

void test('FEAR-96: Divine Celestials Standard seats 5-10 and Plus 8-20', () => {
  assert.equal(minPlayers('holyMoonStars'), 5);
  assert.equal(maxPlayers('holyMoonStars'), 10);
  assert.equal(minPlayers('celestialsPlus'), 8);
  assert.equal(maxPlayers('celestialsPlus'), 20);
  const g = table('holyMoonStars', 10);
  g.sandbox = true;
  assert.throws(
    () => execute(g, host, { action: 'addDummy', name: 'Eleven' }, 1),
    /Divine Celestials seats up to 10 players/,
  );
  const plus = table('celestialsPlus', 20);
  plus.sandbox = true;
  assert.throws(
    () => execute(plus, host, { action: 'addDummy', name: 'Twenty-one' }, 1),
    /Divine Celestials Plus seats up to 20 players/,
  );
});

void test('AC7: the admin switch can turn Plus off without affecting Standard', () => {
  const flags = {
    ...DEFAULT_FLAGS,
    switches: { 'script.horrorsPlus': 'off' as const },
  };
  const standard = table('horrors', 8);
  applyStartFlags(standard, flags, 1);
  const plus = table('horrorsPlus', 8);
  assert.throws(
    () => applyStartFlags(plus, flags, 1),
    /Horrors of Fearville Plus is unavailable right now/,
  );
});

// FEAR-96: Divine Celestials Standard (5–10) and Plus (8–20).
const DC_PLUS_ONLY = [
  'prophet',
  'gravedigger',
  'celestial',
  'priest',
  'necromancer',
  'nightmare',
  'werewolf',
  'dreameater',
  // FEAR-100
  'asterism',
  'nova',
  'redgiant',
  'supernova',
];
const DC_MIN: Record<string, number> = {
  comet: 8,
  prophet: 8,
  werewolf: 8,
  dreameater: 8,
  gravedigger: 10,
  celestial: 10,
  necromancer: 11,
};

void test('FEAR-96 AC1: the lobby offers both Divine Celestials versions; a saved table is Standard', () => {
  const g = table('holyMoonStars', 8);
  const saved = savedGame(JSON.stringify(g));
  assert.equal(saved.script, 'holyMoonStars');
  assert.equal(view(saved, host, 1, 1).scriptName, 'Divine Celestials');
  execute(saved, host, { action: 'setScript', script: 'celestialsPlus' }, 2);
  assert.equal(view(saved, host, 1, 3).scriptName, 'Divine Celestials Plus');
  // Below 8 the Plus version will not deal.
  const small = table('celestialsPlus', 6);
  assert.throws(
    () => execute(small, host, { action: 'randomAssign' }, 1),
    /Join 8–20 players/,
  );
});

void test('FEAR-96 AC2: a Standard deal never includes a Plus-only role; a Plus deal can', () => {
  const standard = scriptRoles('holyMoonStars').map((r) => r.id);
  assert.equal(standard.length, 18);
  for (const id of DC_PLUS_ONLY) assert.ok(!standard.includes(id), id);
  assert.equal(
    scriptRoles('celestialsPlus').length,
    standard.length + DC_PLUS_ONLY.length,
  );
  assert.equal(scriptRoles('celestialsPlus').length, 30);
  const plusDealt = new Set<string>();
  for (let n = 5; n <= 10; n++)
    for (let k = 0; k < 20; k++) {
      const g = table('holyMoonStars', n);
      g.assignmentSeed = `dc-${n}-${k}`;
      execute(g, host, { action: 'randomAssign' }, 1);
      for (const p of g.players)
        assert.ok(!DC_PLUS_ONLY.includes(p.role), `${n}: ${p.role}`);
      const plus = table('celestialsPlus', n + 10);
      plus.assignmentSeed = `dcp-${n}-${k}`;
      execute(plus, host, { action: 'randomAssign' }, 1);
      for (const p of plus.players)
        if (DC_PLUS_ONLY.includes(p.role)) plusDealt.add(p.role);
    }
  assert.ok(plusDealt.size > 0);
  // A Plus-only role on a Standard table is flagged.
  const g = table('holyMoonStars', 8);
  execute(g, host, { action: 'randomAssign' }, 1);
  const villager = g.players.find((p) => role(p.role)?.team === 'townsfolk')!;
  villager.role = villager.shown = 'priest';
  assert.ok(
    view(g, host, 1, 2).issues.some((i) =>
      /Priest is a Divine Celestials Plus role/.test(i),
    ),
  );
});

void test('FEAR-96 AC3: restricted roles are not dealt, masked or flagged below their minimum', () => {
  for (const [id, min] of Object.entries(DC_MIN))
    assert.equal(role(id)?.minPlayers, min, id);
  for (let n = 8; n <= 11; n++)
    for (let k = 0; k < 20; k++) {
      const g = table('celestialsPlus', n);
      g.assignmentSeed = `min-${n}-${k}`;
      execute(g, host, { action: 'randomAssign' }, 1);
      for (const p of g.players)
        assert.ok(n >= (DC_MIN[p.role] ?? 0), `${n}: ${p.role}`);
      // Masks and the Fractured second role offer only roles that fit.
      const form = view(g, host, 1, 1).controls.find(
        (c) => c.action === 'start',
      )!;
      for (const key of ['bluff1', 'fracturedRole']) {
        const field = form.fields.find((f) => f.key === key);
        for (const o of field?.options ?? [])
          assert.ok(n >= (DC_MIN[o.value] ?? 0), `${n}: ${key} ${o.value}`);
      }
    }
  // Assigned by hand below the minimum, setup flags it.
  const g = table('celestialsPlus', 9);
  execute(g, host, { action: 'randomAssign' }, 1);
  const villager = g.players.find(
    (p) => role(p.role)?.team === 'townsfolk' && p.role !== 'gravedigger',
  )!;
  if (!g.players.some((p) => p.role === 'gravedigger'))
    villager.role = villager.shown = 'gravedigger';
  assert.ok(
    view(g, host, 1, 2).issues.some((i) =>
      /The Gravedigger needs 10 or more players/.test(i),
    ),
  );
});

void test('FEAR-96 AC4: Divine Celestials Plus deals and starts every size from 8 to 20', () => {
  for (let n = 8; n <= 20; n++) {
    const g = table('celestialsPlus', n);
    g.assignmentSeed = `full-${n}`;
    execute(g, host, { action: 'randomAssign' }, 1);
    execute(g, host, { ...storytellerPicks(g), action: 'start' }, 2);
    assert.equal(g.phase, 'night', `${n} players`);
  }
});
