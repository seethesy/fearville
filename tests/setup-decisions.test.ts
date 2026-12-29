// The Setup step's decisions: one per pick the server requires before the
// first night, only for the roles and curses in play, never filled in, each
// saved with `saveSetup`; a role change clears the picks that depended on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  role,
  scriptRoles,
  type Game,
} from '../lib/game/types.ts';
import { execute, setupChecks } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { setupDecisions } from '../app/table/page/setup-decisions.ts';
import { placeRoleSet } from './setup-picks.ts';

const host = { id: 'host', host: true };
let now = 1;
const run = (g: Game, c: Record<string, unknown>) =>
  execute(g, host, c as never, (now += 1));
const decisions = (g: Game) => setupDecisions(view(g, host, 1, now));
const marked = (g: Game) => setupChecks(g).some((c) => c.step === 'setup');

function lobby(script: string, n: number) {
  const g = newGame('PICKS', 'Host');
  g.script = script as Game['script'];
  g.players = Array.from({ length: n }, (_, i) =>
    newPlayer('P' + (i + 1), i + 1),
  );
  return g;
}

// A Plus table of twelve with a Detective, an Executioner, a Guardian and
// the Fractured curse, every role and curse placed but no pick made.
function fullTable() {
  const g = lobby('horrorsPlus', 12);
  run(g, {
    action: 'setRoleDistribution',
    townsfolk: 7,
    cursed: 2,
    traveler: 2,
    minion: 2,
    demon: 1,
  });
  run(g, {
    action: 'setRoleSet',
    roles: [
      'detective',
      'doctor',
      'watchman',
      'teacher',
      'hunter',
      'pastor',
      'tracker',
      'executioner',
      'guardian',
      'banshee',
      'basilisk',
      'monster',
    ],
    curses: ['fractured', 'amnesiac'],
  });
  placeRoleSet(g, (now += 1));
  const villagers = g.players.filter(
    (p) => role(p.role)?.team === 'townsfolk' && p.role !== 'detective',
  );
  run(g, {
    action: 'saveSetup',
    curse_fractured: villagers[0].id,
    curse_amnesiac: villagers[1].id,
  });
  return g;
}

// Makes a decision the way the Storyteller does: an allowed option of each.
function choose(g: Game, key: string) {
  const d = decisions(g).find((d) => d.key === key)!;
  const open = d.options.filter((o) => !o.disabled);
  if (d.kind === 'masks') {
    const second = g.players.find((p) => p.curse === 'fractured')?.fractured;
    const masks = open
      .map((o) => o.value)
      .filter((id) => id !== second)
      .slice(0, d.need);
    run(g, {
      action: 'saveSetup',
      bluff1: masks[0] ?? '',
      bluff2: masks[1] ?? '',
      bluff3: masks[2] ?? '',
    });
  } else {
    const masks = g.bluffs;
    const pick = open.find((o) => !masks.includes(o.value))!;
    run(g, { action: 'saveSetup', [key]: pick.value });
  }
}

void test('every required pick in play has a decision, and none is filled in', () => {
  const g = fullTable();
  const list = decisions(g);
  assert.deepEqual(
    list.map((d) => d.title),
    [
      'Horror masks',
      'Fractured second role',
      'Sinful Villager',
      'Executioner’s target',
      'Guardian’s ward',
    ],
  );
  for (const d of list) {
    assert.deepEqual(d.values, [], d.title);
    assert.equal(d.done, false, d.title);
    assert.ok(d.missing, d.title);
  }
  assert.equal(list[0].chip, '0 of 3');
  assert.ok(list.slice(1).every((d) => d.chip === 'Not chosen'));
  assert.match(list[1].note ?? '', /carries the Fractured curse/);
  assert.match(list[3].note ?? '', /, the Executioner\.$/);
  // Disallowed options stay listed, greyed with the reason.
  const target = list.find((d) => d.kind === 'charge')!;
  const self = target.options.find((o) => o.value === target.holder!.id)!;
  assert.ok(self.disabled && self.reason, 'the Executioner themself');
  const sinful = list.find((d) => d.kind === 'sinful')!;
  assert.ok(sinful.options.some((o) => o.disabled && o.reason));
  assert.equal(sinful.options.length, g.players.length);
  // A Villager carrying a curse is not uncursed.
  const cursed = g.players.find((p) => p.curse === 'amnesiac')!;
  assert.match(
    sinful.options.find((o) => o.value === cursed.id)?.reason ?? '',
    /carries the Amnesiac curse\. The Sinful Villager is uncursed\./,
  );
  // The step is marked, and the first night can't start.
  assert.ok(marked(g));
  assert.throws(() => run(g, { action: 'start' }));

  // Each pick turns its chip into a check; then the night can start.
  for (const d of list) {
    choose(g, d.key);
    const now = decisions(g).find((x) => x.key === d.key)!;
    assert.equal(now.done, true, d.title);
    assert.notEqual(now.chip, 'Not chosen');
  }
  // With both roles known, the Fractured player's first night is a decision
  // of its own, and names no third role.
  const first = decisions(g).find((d) => !d.done)!;
  assert.equal(first.title, 'Fractured role on night 1');
  assert.deepEqual(
    new Set(first.options.map((o) => o.value)),
    new Set(
      g.players
        .filter((p) => p.curse === 'fractured')
        .flatMap((p) => [p.role, p.fractured]),
    ),
  );
  assert.throws(() => run(g, { action: 'start' }), /on the first night/);
  choose(g, first.key);
  assert.equal(decisions(g)[0].chip, '3 of 3');
  assert.ok(!marked(g), JSON.stringify(setupChecks(g)));
  run(g, { action: 'start' });
  assert.equal(g.phase, 'night');
});

void test('with none of those roles or curses in play, only the Horror masks are left', () => {
  const g = lobby('horrorsPlus', 12);
  run(g, { action: 'choosePreset', preset: 'horrorsPlus-12-courthouse' });
  placeRoleSet(g, (now += 1));
  assert.deepEqual(
    decisions(g).map((d) => d.title),
    ['Horror masks'],
  );
});

void test('a Fractured curse not on a seat yet waits for the Seats step', () => {
  const g = lobby('horrorsPlus', 12);
  run(g, { action: 'choosePreset', preset: 'horrorsPlus-12-sanctuary' });
  placeRoleSet(g, (now += 1));
  const d = decisions(g).find((d) => d.kind === 'fractured')!;
  assert.match(d.waiting ?? '', /Seats step/);
  assert.equal(d.done, false);
});

void test('a Horror mask and the Fractured second role are never the same role', () => {
  const g = fullTable();
  choose(g, 'masks');
  const masks = decisions(g).find((d) => d.kind === 'masks')!;
  assert.equal(masks.done, true);
  // Each mask is greyed as the second role, with the reason.
  const second = decisions(g).find((d) => d.kind === 'fractured')!;
  for (const id of masks.values)
    assert.match(
      second.options.find((o) => o.value === id)?.reason ?? '',
      /is a Horror mask: take it off the masks first\./,
    );
  // A second role saved over a mask leaves that mask to choose again, as
  // the setup checks say.
  run(g, { action: 'saveSetup', fracturedRole: masks.values[0] });
  const after = decisions(g).find((d) => d.kind === 'masks')!;
  assert.equal(after.done, false);
  assert.equal(after.chip, '2 of 3');
  assert.ok(setupChecks(g).some((c) => /Horror masks/.test(c.text)));
});

void test('replacing a seat’s role clears the picks that depended on it and marks the step', () => {
  const g = fullTable();
  for (const d of decisions(g)) choose(g, d.key);
  choose(g, 'fracturedNext');
  assert.ok(!marked(g));
  const executioner = g.players.find((p) => p.role === 'executioner')!;
  // The Storyteller puts a Villager role from outside the set on that seat.
  const spare = scriptRoles('horrorsPlus').find(
    (r) => r.team === 'townsfolk' && !g.players.some((p) => p.role === r.id),
  )!;
  run(g, { action: 'assignRole', player: executioner.id, role: spare.id });
  assert.equal(executioner.charge, undefined);
  assert.ok(
    !decisions(g).some((d) => d.key === 'charge_' + executioner.id),
    'no Executioner, no target to choose',
  );
  // The Guardian's role moves to the Fractured player's seat: both lose
  // their picks, and the step is marked again.
  const fractured = g.players.find((p) => p.curse === 'fractured')!;
  const guardian = g.players.find((p) => p.role === 'guardian')!;
  run(g, { action: 'assignRole', player: fractured.id, role: 'guardian' });
  assert.equal(guardian.charge, undefined);
  assert.ok(marked(g));
  const open = decisions(g).filter((d) => !d.done);
  assert.ok(open.length > 0);
  assert.ok(open.every((d) => d.missing || d.waiting));
});

void test('a Divine Celestials table lists its own picks the same way', () => {
  const g = lobby('holyMoonStars', 7);
  const counts = { townsfolk: 4, minion: 2, demon: 1 } as const;
  const roles = (['townsfolk', 'minion', 'demon'] as const).flatMap((t) =>
    scriptRoles('holyMoonStars')
      .filter((r) => r.team === t && !r.minPlayers)
      .map((r) => r.id)
      .filter((id) => t !== 'townsfolk' || id !== 'guardianangel')
      .slice(0, counts[t] - (t === 'townsfolk' ? 1 : 0)),
  );
  roles.unshift('guardianangel');
  g.players.forEach((p, i) => {
    p.role = roles[i];
    p.shown = roles[i];
  });
  const list = decisions(g);
  const ward = list.find((d) => d.title === 'Guardian Angel’s ward');
  assert.ok(ward, JSON.stringify(list.map((d) => d.title)));
  assert.equal(ward.done, false);
  assert.ok(list.some((d) => d.kind === 'masks'));
});
