// FEAR-65: ineligible players and roles in Storyteller pickers are greyed out
// with the reason, the override unlocks only soft rules, and the server
// rejects a pick with the same reason text.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  type Game,
  type Option,
} from '../lib/game/types.ts';
import { execute, tasks } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { hmsResolve, TARGET_LIFE, targetLifeVerdict } from '../lib/game/hms.ts';
import { hmsNightFields } from '../lib/game/hms-view.ts';
import { eligibleField } from '../lib/game/choices.ts';
import {
  hardRule,
  softRule,
  withVerdict,
  eligibleOptions,
  choosable,
  checkPick,
} from '../lib/game/eligibility.ts';
import { startForm } from './setup-picks.ts';

const host = { id: 'host', host: true };

void test('the eligibility builder marks soft and hard rules with their reason', () => {
  const options = eligibleOptions(
    ['a', 'b', 'c'],
    (id) => ({ value: id, label: id.toUpperCase() }),
    (id) =>
      id === 'b'
        ? softRule('B breaks a standard rule.')
        : id === 'c'
          ? hardRule('C is impossible.')
          : null,
  );
  assert.deepEqual(options, [
    { value: 'a', label: 'A' },
    {
      value: 'b',
      label: 'B',
      disabled: true,
      reason: 'B breaks a standard rule.',
      soft: true,
    },
    { value: 'c', label: 'C', disabled: true, reason: 'C is impossible.' },
  ]);
  const [a, b, c] = options;
  assert.deepEqual(withVerdict(a, null), a);
  // The override unlocks only the soft rule.
  assert.deepEqual(
    options.map((o) => choosable(o, false)),
    [true, false, false],
  );
  assert.deepEqual(
    options.map((o) => choosable(o, true)),
    [true, true, false],
  );
  // The server rejects with the same reason: a soft rule only without the
  // override, a hard rule always.
  const command = { action: 'start' };
  assert.throws(
    () => checkPick(softRule(b.reason!), command),
    (e: Error) =>
      e.message ===
      'B breaks a standard rule. Use a Storyteller override if needed.',
  );
  checkPick(softRule(b.reason!), { ...command, override: true });
  assert.throws(
    () => checkPick(hardRule(c.reason!), { ...command, override: true }),
    (e: Error) => e.message === 'C is impossible.',
  );
  checkPick(null, command);
});

// 9 players on Plus: 5 Villagers (1 Cursed), 2 Travelers, a Haunt, a Horror.
// Seat n is P<n>; the Detective (P3) needs a Sinful Villager.
const ROLES = [
  'doctor',
  'watchman',
  'detective',
  'psychic',
  'judge',
  'executioner',
  'guardian',
  'basilisk',
  'monster',
];
function lobby(): Game {
  const g = newGame('PICK', 'Host');
  g.script = 'horrorsPlus';
  g.players = ROLES.map((r, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    role: r,
    shown: r,
  }));
  g.roleDistribution = {
    townsfolk: 5,
    outsider: 0,
    traveler: 2,
    minion: 1,
    demon: 1,
  };
  g.cursed = 1;
  return g;
}
const P = (g: Game, n: number) => g.players[n - 1];
// A valid deal; each test changes one pick.
const valid = (g: Game) => ({
  action: 'start',
  bluff1: 'hoflibrarian',
  bluff2: 'mortician',
  bluff3: 'sheriff',
  ['charge_' + P(g, 6).id]: P(g, 1).id,
  ['charge_' + P(g, 7).id]: P(g, 2).id,
  curse_vengeful: P(g, 4).id,
  redHerring: P(g, 5).id,
});
const option = (g: Game, key: string, value: string) =>
  startForm(g)
    .fields.find((f) => f.key === key)!
    .options!.find((o) => o.value === value)!;
// AC6: the start command refuses the pick with the option's own reason.
function refuses(
  g: Game,
  picks: Record<string, unknown>,
  reason: string,
  override = false,
) {
  assert.throws(
    () =>
      execute(
        g,
        host,
        { ...valid(g), ...picks, ...(override ? { override: true } : {}) },
        1,
      ),
    (e: Error) => e.message.startsWith(reason),
  );
  assert.equal(g.phase, 'lobby');
}

void test('a curse on a non-Villager is greyed out for good, and refused with the same reason', () => {
  const g = lobby();
  for (const n of [6, 8, 9]) {
    const o = option(g, 'curse_vengeful', P(g, n).id);
    assert.equal(o.disabled, true);
    assert.equal(o.soft, undefined, 'a hard rule');
    refuses(g, { curse_vengeful: P(g, n).id }, o.reason!, true);
  }
  assert.equal(
    option(g, 'curse_vengeful', P(g, 9).id).reason,
    'Only Villagers can be cursed. P9 is the Horror.',
  );
  assert.equal(
    option(g, 'curse_amnesiac', P(g, 8).id).reason,
    'Only Villagers can be cursed. P8 is a Haunt.',
  );
  assert.equal(option(g, 'curse_vengeful', P(g, 1).id).disabled, undefined);
});

void test('the Sinful Villager is a Villager (hard) and uncursed (soft)', () => {
  const g = lobby();
  const haunt = option(g, 'redHerring', P(g, 8).id);
  assert.equal(haunt.disabled, true);
  assert.equal(haunt.soft, undefined);
  assert.equal(
    haunt.reason,
    'Only Villagers can be the Sinful Villager. P8 is a Haunt.',
  );
  refuses(g, { redHerring: P(g, 8).id }, haunt.reason!, true);
  // The cursed Sinful Villager depends on the form's other picks: the dialog
  // greys it out as the form changes, and the server refuses it without the
  // override with the same reason.
  const control = startForm(g);
  const values = {
    ...Object.fromEntries(control.fields.map((f) => [f.key, f.value])),
    curse_vengeful: P(g, 4).id,
  };
  const sinful = eligibleField(
    control.fields.find((f) => f.key === 'redHerring')!,
    control,
    values,
    view(g, host, 1, 1),
  ).options!.find((o) => o.value === P(g, 4).id)!;
  assert.deepEqual(
    { disabled: sinful.disabled, soft: sinful.soft },
    { disabled: true, soft: true },
  );
  assert.equal(
    sinful.reason,
    'P4 carries the Vengeful curse. The Sinful Villager is uncursed.',
  );
  refuses(g, { redHerring: P(g, 4).id }, sinful.reason!);
  // The same pair seen from the curse picker.
  const cursedSinful = eligibleField(
    control.fields.find((f) => f.key === 'curse_amnesiac')!,
    control,
    { ...values, redHerring: P(g, 5).id },
    view(g, host, 1, 1),
  ).options!.find((o) => o.value === P(g, 5).id)!;
  assert.equal(cursedSinful.soft, true);
  assert.equal(
    cursedSinful.reason,
    'P5 is already the Detective’s Sinful Villager.',
  );
  // The override deals it.
  execute(g, host, { ...valid(g), redHerring: P(g, 4).id, override: true }, 1);
  assert.equal(g.phase, 'night');
  assert.equal(g.redHerring, P(g, 4).id);
});

void test('two curses on one player are greyed out for good', () => {
  const g = lobby();
  g.cursed = 2;
  const control = startForm(g);
  const values = {
    ...Object.fromEntries(control.fields.map((f) => [f.key, f.value])),
    curse_vengeful: P(g, 1).id,
  };
  const o = eligibleField(
    control.fields.find((f) => f.key === 'curse_amnesiac')!,
    control,
    values,
    view(g, host, 1, 1),
  ).options!.find((o) => o.value === P(g, 1).id)!;
  assert.equal(o.disabled, true);
  assert.equal(o.soft, undefined);
  assert.equal(
    o.reason,
    'P1 already carries the Vengeful curse. Each Villager carries at most one.',
  );
  refuses(
    g,
    { curse_vengeful: P(g, 1).id, curse_amnesiac: P(g, 1).id },
    o.reason!,
    true,
  );
});

void test('AC1: the Horror as the Executioner’s target is soft; themself is hard', () => {
  const g = lobby();
  const exec = P(g, 6);
  const horror = option(g, 'charge_' + exec.id, P(g, 9).id);
  assert.deepEqual(
    { disabled: horror.disabled, soft: horror.soft, reason: horror.reason },
    {
      disabled: true,
      soft: true,
      reason: 'P9 is the Horror. The Executioner’s target is never the Horror.',
    },
  );
  const self = option(g, 'charge_' + exec.id, exec.id);
  assert.equal(self.soft, undefined);
  assert.equal(
    self.reason,
    'P6 is the Executioner and can’t be their own target.',
  );
  refuses(g, { ['charge_' + exec.id]: exec.id }, self.reason!, true);
  refuses(g, { ['charge_' + exec.id]: P(g, 9).id }, horror.reason!);
  execute(
    g,
    host,
    { ...valid(g), ['charge_' + exec.id]: P(g, 9).id, override: true },
    1,
  );
  assert.equal(exec.charge, P(g, 9).id);
});

void test('a Fractured second role in play is greyed out for good', () => {
  const g = lobby();
  const roles = startForm(g).fields.find((f) => f.key === 'fracturedRole')!;
  const doctor = roles.options!.find((o) => o.value === 'doctor')!;
  assert.equal(doctor.disabled, true);
  assert.equal(doctor.soft, undefined);
  assert.equal(
    doctor.reason,
    'In play: P1. The second role is an out-of-play Villager.',
  );
  assert.equal(
    roles.options!.find((o) => o.value === 'bodyguard')!.disabled,
    undefined,
  );
  refuses(
    g,
    {
      curse_vengeful: '',
      curse_fractured: P(g, 4).id,
      fracturedRole: 'doctor',
    },
    doctor.reason!,
    true,
  );
});

void test('AC3: the override never skips a required pick', () => {
  // A refused start may leave its applied picks behind in a bare unit test
  // (the table object discards them), so each case starts from a new lobby.
  let g = lobby();
  const exec = P(g, 6);
  assert.throws(
    () =>
      execute(
        g,
        host,
        { ...valid(g), ['charge_' + exec.id]: '', override: true },
        1,
      ),
    /^Error: Choose every required pick before dealing roles: P6’s Executioner target\.$/,
  );
  g = lobby();
  assert.throws(
    () =>
      execute(
        g,
        host,
        {
          ...valid(g),
          redHerring: '',
          bluff2: '',
          bluff3: '',
          override: true,
        },
        1,
      ),
    /required pick before dealing roles: the Detective’s Sinful Villager, 2 Horror bluffs\./,
  );
  assert.equal(g.phase, 'lobby');
  // The form marks the required picks, so the dialog can name what is left.
  const required = startForm(g)
    .fields.filter((f) => f.required)
    .map((f) => f.key);
  for (const key of [
    'bluff1',
    'bluff2',
    'bluff3',
    'redHerring',
    'charge_' + P(g, 6).id,
    'charge_' + P(g, 7).id,
  ])
    assert.ok(required.includes(key), key);
});

void test('AC4: the Seats role picker offers this script’s roles and says whose a role in play is', () => {
  const g = lobby();
  const assign = view(g, host, 1, 1).controls.find(
    (c) => c.action === 'assignRole' && c.fields[0].value === P(g, 1).id,
  )!;
  const roles = assign.fields.find((f) => f.key === 'role')!;
  assert.equal(roles.value, 'doctor');
  const options = roles.options as Option[];
  assert.ok(
    options.every((o) => !o.disabled),
    'every script role is choosable',
  );
  assert.ok(!options.some((o) => o.value === 'atheist'), 'not on this script');
  assert.equal(
    options.find((o) => o.value === 'watchman')!.reason,
    'In play: P2. Choosing it swaps P1’s and P2’s characters.',
  );
  assert.equal(options.find((o) => o.value === 'doctor')!.reason, undefined);
  assert.equal(options.find((o) => o.value === 'bodyguard')!.reason, undefined);
  // Players never get the picker.
  assert.ok(
    !view(g, { id: P(g, 1).id, host: false }, 1, 1).controls.some(
      (c) => c.action === 'assignRole',
    ),
  );
  execute(
    g,
    host,
    { action: 'assignRole', player: P(g, 1).id, role: 'watchman' },
    1,
  );
  assert.equal(P(g, 1).role, 'watchman');
  assert.equal(P(g, 2).role, 'doctor');
});

void test('AC5: a night task that needs a living target greys out dead players for good', () => {
  const g = lobby();
  execute(g, host, valid(g), 1);
  const dead = P(g, 4);
  dead.alive = dead.publicAlive = false;
  const t = tasks(g).find((t) => t.role === 'basilisk')!;
  const ps = g.players.map((p) => ({ value: p.id, label: p.name }));
  const target = hmsNightFields(g, t, ps).fields.find(
    (f) => f.key === 'target',
  )!;
  const o = target.options!.find((o) => o.value === dead.id)!;
  assert.equal(o.disabled, true);
  assert.equal(o.soft, undefined);
  assert.equal(o.reason, 'P4 is dead. This ability needs a living player.');
  assert.equal(
    target.options!.find((o) => o.value === P(g, 5).id)!.disabled,
    undefined,
  );
  assert.throws(
    () =>
      hmsResolve(
        g,
        t,
        { action: 'night', task: t.key, target: dead.id, override: true },
        2,
      ),
    (e: Error) => e.message === o.reason,
  );
  // A dead target is required where the ability reaches the dead.
  assert.equal(
    targetLifeVerdict('mortician', P(g, 5))?.reason,
    'P5 is alive. This ability needs a dead player.',
  );
  assert.equal(targetLifeVerdict('mortician', dead), null);
  assert.equal(targetLifeVerdict('detective', dead), null, 'no life rule');
  assert.equal(TARGET_LIFE.basilisk, 'living');
});
