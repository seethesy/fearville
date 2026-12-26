// The Storyteller's Setup tab marks a step for each unmet setup requirement:
// the server tags every setup check with the step that fixes it, and the
// setup picks can be saved in the lobby before the first night starts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  role,
  scriptRoles,
  SETUP_STEPS,
  type Game,
  type SetupStep,
} from '../lib/game/types.ts';
import { execute, setupChecks, setupIssues } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import {
  placeRoleSet,
  randomizeRoles,
  storytellerPicks,
} from './setup-picks.ts';

const host = { id: 'host', host: true };

function lobby(script: 'horrors' | 'horrorsPlus' | 'holyMoonStars', n: number) {
  const g = newGame('STEPS', 'Host');
  g.script = script;
  g.players = Array.from({ length: n }, (_, i) =>
    newPlayer('P' + (i + 1), i + 1),
  );
  return g;
}
const steps = (g: Game) => new Set(setupChecks(g).map((c) => c.step));
const at = (g: Game, step: SetupStep) =>
  setupChecks(g)
    .filter((c) => c.step === step)
    .map((c) => c.text);
// The setup picks of the start form, as the Storyteller would choose them.
const picks = (g: Game) =>
  Object.fromEntries(
    Object.entries(storytellerPicks(g)).filter(([key]) =>
      /^(bluff\d|curse_|fracturedRole$|redHerring$|charge_)/.test(key),
    ),
  );

void test('the steps are Roles, Seats, Setup and Night Rite, in that order', () => {
  assert.deepEqual(SETUP_STEPS, ['roles', 'seats', 'setup', 'rite']);
});

void test('every setup issue is a tagged setup check, in the same order', () => {
  const g = lobby('horrors', 9);
  g.players[2].seat = 0;
  assert.deepEqual(
    setupChecks(g).map((c) => c.text),
    setupIssues(g),
  );
  for (const c of setupChecks(g)) assert.ok(SETUP_STEPS.includes(c.step));
});

void test('a fresh lobby marks Roles, Seats and Setup; a preset moves the counts to Seats', () => {
  const g = lobby('horrors', 9);
  assert.deepEqual(steps(g), new Set(['roles', 'seats', 'setup']));
  assert.match(at(g, 'roles').join(' '), /Expected 6 Villagers/);
  assert.match(at(g, 'seats').join(' '), /to every seat/);
  assert.match(at(g, 'setup').join(' '), /curse|Horror masks/);
  execute(
    g,
    host,
    { action: 'choosePreset', preset: 'horrors-9-fear-and-fire' },
    1,
  );
  // The role set has the table's counts: only placing it is left.
  assert.deepEqual(at(g, 'roles'), []);
  assert.match(at(g, 'seats').join(' '), /Expected 6 Villagers/);
  placeRoleSet(g, 2);
  // The set's curse is still to place on a Villager: Seats stays marked.
  assert.deepEqual(steps(g), new Set(['seats', 'setup']));
  assert.deepEqual(at(g, 'seats'), [
    'Place exactly 1 curse on different Villagers (0 placed).',
  ]);
  const villager = g.players.find((p) => p.role === 'doctor')!;
  execute(
    g,
    host,
    { action: 'saveSetup', curse_fractured: villager.id, fracturedRole: '' },
    3,
  );
  assert.deepEqual(steps(g), new Set(['setup']));
});

void test('a role set with the wrong counts keeps the counts on Roles', () => {
  const g = lobby('horrors', 9);
  execute(
    g,
    host,
    { action: 'setRoleSet', roles: ['doctor', 'monster'], curses: [] },
    1,
  );
  assert.match(at(g, 'roles').join(' '), /Expected 6 Villagers/);
});

void test('a player without a seat marks Seats; unplaced vigils mark the Night Rite', () => {
  const g = lobby('horrors', 9);
  execute(
    g,
    host,
    { action: 'choosePreset', preset: 'horrors-9-fear-and-fire' },
    1,
  );
  placeRoleSet(g, 2);
  g.players[0].seat = 0;
  assert.match(at(g, 'seats').join(' '), /P1 has no seat yet/);
  g.players[0].seat = 1;
  execute(
    g,
    host,
    {
      action: 'configureRite',
      config: { enabled: true, patterns: ['board'] },
    },
    3,
  );
  assert.ok(steps(g).has('rite'));
  assert.match(at(g, 'rite').join(' '), /Night Rite vigil/);
});

void test('the Storyteller view carries the checks; a player view never does', () => {
  const g = lobby('horrors', 9);
  const own = view(g, host, 1, 1);
  assert.deepEqual(own.setupChecks, setupChecks(g));
  const player = view(g, { id: g.players[0].id, host: false }, 1, 1);
  assert.deepEqual(player.setupChecks, []);
  assert.deepEqual(player.issues, []);
  assert.equal(
    player.controls.some((c) => c.action === 'saveSetup'),
    false,
  );
});

void test('the setup picks save in the lobby, clear the Setup step and start the first night as before', () => {
  const g = lobby('horrors', 9);
  execute(
    g,
    host,
    { action: 'choosePreset', preset: 'horrors-9-fear-and-fire' },
    1,
  );
  placeRoleSet(g, 2);
  const chosen = picks(g);
  assert.ok(Object.keys(chosen).some((key) => key.startsWith('curse_')));
  const summary = execute(g, host, { action: 'saveSetup', ...chosen }, 3);
  assert.equal(summary, 'Setup picks saved.');
  assert.equal(g.phase, 'lobby');
  assert.deepEqual(setupChecks(g), []);
  // The saved masks and curses come back as the form's values.
  const form = view(g, host, 1, 1).controls.find(
    (c) => c.action === 'saveSetup',
  )!;
  for (const [key, value] of Object.entries(chosen))
    if (value)
      assert.equal(form.fields.find((f) => f.key === key)?.value, value, key);
  // Start the first night: the start command alone, nothing re-sent.
  execute(g, host, { action: 'start', confirmSetup: true }, 4);
  assert.equal(g.phase, 'night');
  assert.equal(g.night, 1);
});

void test('saving a pick refuses what the start command refuses and clears a pick sent empty', () => {
  const g = lobby('horrors', 9);
  execute(
    g,
    host,
    { action: 'choosePreset', preset: 'horrors-9-fear-and-fire' },
    1,
  );
  placeRoleSet(g, 2);
  const horror = g.players.find((p) => p.role === 'monster')!;
  const curse = g.roleSet!.curses[0];
  // A curse goes on a Villager: the Horror is refused, nothing is saved.
  assert.throws(
    () =>
      execute(
        g,
        host,
        { action: 'saveSetup', ['curse_' + curse]: horror.id },
        3,
      ),
    /Villager/,
  );
  assert.equal(
    g.players.some((p) => p.curse),
    false,
  );
  const villager = g.players.find((p) => p.role === 'doctor')!;
  execute(g, host, { action: 'saveSetup', ['curse_' + curse]: villager.id }, 4);
  assert.equal(villager.curse, curse);
  execute(g, host, { action: 'saveSetup', ['curse_' + curse]: '' }, 5);
  assert.equal(villager.curse, undefined);
  execute(g, host, { action: 'saveSetup', bluff1: 'tracker' }, 6);
  assert.deepEqual(g.bluffs, ['tracker']);
  execute(g, host, { action: 'saveSetup', bluff1: '' }, 7);
  assert.deepEqual(g.bluffs, []);
});

void test('a curse taken out of the role set comes off its Villager', () => {
  const g = lobby('horrors', 9);
  execute(
    g,
    host,
    { action: 'choosePreset', preset: 'horrors-9-fear-and-fire' },
    1,
  );
  placeRoleSet(g, 2);
  const curse = g.roleSet!.curses[0];
  const villager = g.players.find((p) => p.role === 'doctor')!;
  execute(g, host, { action: 'saveSetup', ['curse_' + curse]: villager.id }, 3);
  assert.equal(villager.curse, curse);
  execute(
    g,
    host,
    { action: 'setRoleSet', roles: g.roleSet!.roles, curses: [] },
    4,
  );
  assert.equal(villager.curse, undefined);
  assert.equal(villager.role, 'doctor');
});

void test('a role taken back leaves its seat open and marks Seats', () => {
  const g = lobby('horrors', 9);
  execute(
    g,
    host,
    { action: 'choosePreset', preset: 'horrors-9-fear-and-fire' },
    1,
  );
  placeRoleSet(g, 2);
  const seat = g.players.find((p) => p.role === 'doctor')!;
  const curse = g.roleSet!.curses[0];
  execute(g, host, { action: 'saveSetup', ['curse_' + curse]: seat.id }, 3);
  assert.deepEqual(at(g, 'seats'), []);
  const said = execute(
    g,
    host,
    { action: 'assignRole', player: seat.id, role: '' },
    4,
  );
  assert.equal(seat.role, '');
  assert.equal(seat.shown, '');
  // The role and the curse stay in the set, to place again, and it says so.
  assert.ok(g.roleSet!.roles.includes('doctor'));
  assert.equal(seat.curse, undefined);
  assert.match(String(said), /Took Doctor back.*curse is to place again/);
  assert.match(at(g, 'seats').join(' '), /to every seat/);
  // Nothing to take back changes nothing.
  assert.match(
    String(
      execute(
        g,
        host,
        { action: 'assignRole', player: seat.id, role: '' },
        5,
      ),
    ),
    /no character/,
  );
});

void test('a curse stays with its player while their new role is a Villager', () => {
  const g = lobby('horrors', 9);
  execute(
    g,
    host,
    { action: 'choosePreset', preset: 'horrors-9-fear-and-fire' },
    1,
  );
  placeRoleSet(g, 2);
  const holder = g.players.find((p) => p.role === 'doctor')!;
  const villager = g.players.find(
    (p) => p !== holder && role(p.role)?.team === 'townsfolk',
  )!;
  const horror = g.players.find((p) => role(p.role)?.team === 'demon')!;
  const other = villager.role;
  const spare = scriptRoles('horrors').find(
    (r) => r.team === 'townsfolk' && !g.roleSet!.roles.includes(r.id),
  )!.id;
  execute(
    g,
    host,
    {
      action: 'saveSetup',
      curse_fractured: holder.id,
      fracturedRole: spare,
    },
    3,
  );
  // Two Villagers swap: the curse and its second role stay on the seat.
  execute(
    g,
    host,
    { action: 'assignRole', player: villager.id, role: 'doctor' },
    4,
  );
  assert.deepEqual(
    [holder.role, holder.curse, holder.fractured, villager.curse],
    [other, 'fractured', spare, undefined],
  );
  // The second role is out of play: put on the seat itself, it is to choose
  // again and the curse stays.
  execute(
    g,
    host,
    { action: 'assignRole', player: holder.id, role: spare },
    5,
  );
  assert.deepEqual([holder.curse, holder.fractured], ['fractured', undefined]);
  // The Horror carries no curse: it comes off and the answer says so.
  const said = execute(
    g,
    host,
    { action: 'assignRole', player: holder.id, role: horror.role },
    6,
  );
  assert.equal(holder.curse, undefined);
  assert.match(
    String(said),
    /The Fractured curse is to place again: .* is not a Villager/,
  );
});

void test('without a role set, a table that needs curses starts at Roles', () => {
  const g = lobby('horrors', 9);
  assert.equal(g.roleSet, undefined);
  assert.match(at(g, 'roles').join(' '), /Choose 1 curse .*\(0 chosen\)/);
});

void test('only the Storyteller saves setup picks, and only in the lobby', () => {
  const g = lobby('horrors', 9);
  assert.throws(
    () =>
      execute(
        g,
        { id: g.players[0].id, host: false },
        { action: 'saveSetup', bluff1: 'tracker' },
        1,
      ),
    /Only the Storyteller/,
  );
  g.phase = 'night';
  assert.throws(
    () => execute(g, host, { action: 'saveSetup', bluff1: 'tracker' }, 2),
    /lobby/,
  );
});

void test('Divine Celestials tags its checks the same way', () => {
  const g = lobby('holyMoonStars', 8);
  assert.ok(steps(g).has('roles'));
  assert.ok(steps(g).has('seats'));
  // Randomize saves the role set; each role is then placed on a seat.
  randomizeRoles(g, 1, 'steps');
  assert.deepEqual(at(g, 'roles'), []);
  // Curses are placed on seats.
  assert.deepEqual(at(g, 'seats'), [
    'Place exactly 1 curse on different Villagers (0 placed).',
  ]);
});

void test('the Night Rite step is marked only while the Night Rite is on and a vigil setting is missing', () => {
  const g = lobby('horrors', 9);
  let now = 1;
  const rite = (enabled: boolean, extra: Record<string, unknown> = {}) =>
    execute(
      g,
      host,
      {
        action: 'configureRite',
        config: { enabled, patterns: ['board', 'grid'] },
        ...extra,
      },
      (now += 1),
    );
  // Off: no seat is in a vigil, and nothing marks the step.
  rite(false);
  assert.ok(!steps(g).has('rite'));
  // On with every seat unplaced: marked, naming the seats.
  rite(true);
  assert.match(
    at(g, 'rite').join(' '),
    /Place these seats in a Night Rite vigil/,
  );
  // Shuffle vigils places every seat and clears the mark.
  rite(true, { redeal: true });
  assert.ok(!steps(g).has('rite'));
  // Off again: the saved vigils stay, and the step stays clear.
  g.players.push(newPlayer('P10', 10));
  assert.ok(steps(g).has('rite'));
  rite(false);
  assert.ok(!steps(g).has('rite'));
});

void test('each vigil is named after its puzzle, numbered when two share one', () => {
  const g = lobby('horrors', 9);
  execute(
    g,
    host,
    {
      action: 'configureRite',
      config: { enabled: true, patterns: ['board'] },
      redeal: true,
    },
    1,
  );
  const plans = g.rite!.plans;
  assert.equal(plans.length, 3);
  const titles = plans.map(
    (plan) =>
      (
        view(g, { id: plan.members[0], host: false }, 1, 1).rite as {
          squad?: { title: string };
        } | null
      )?.squad?.title,
  );
  assert.deepEqual(titles, [
    'Escape Fearville 1',
    'Escape Fearville 2',
    'Escape Fearville 3',
  ]);
});
