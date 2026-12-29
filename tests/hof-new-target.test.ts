// An Executioner whose target is gone: the Storyteller picks another, however
// the first was lost and however often, no morning opens before the pick, and
// nobody but that Executioner is told.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  type Command,
  type Game,
  type Phase,
} from '../lib/game/types.ts';
import { execute, tick } from '../lib/game/engine.ts';
import { dawnPlan } from '../lib/game/engine/announce.ts';
import { NO_CHOICES } from '../lib/game/dawn-plan.ts';
import { hms } from '../lib/game/hms.ts';
import { removeMember } from '../lib/game/membership.ts';
import { enqueueDeath, pendingDeath } from '../lib/game/rules/night.ts';
import { awaitingTarget } from '../lib/game/rules/target.ts';
import { view } from '../lib/game/view.ts';

const host = { id: 'host', host: true };
const NOW = 1_800_000_000_000;
// Seat n is P<n>. The Executioner's first target is the Doctor.
const [MONSTER, DOCTOR, EXECUTIONER, VIGILANTE, JUDGE, JESTER] = [
  1, 2, 3, 4, 5, 6,
];
const ROLES = [
  'monster',
  'doctor',
  'executioner',
  'vigilante',
  'judge',
  'jester',
  'succubus',
  'tracker',
];
const id = (n: number) => 'p' + n;
const P = (g: Game, n: number) => g.players.find((p) => p.id === id(n))!;
const run = (g: Game, c: Command, actor = host) => execute(g, actor, c, NOW);
const seen = (g: Game, n: number) =>
  view(g, { id: id(n), host: false }, 1, NOW);

function table(phase: Phase, roles = ROLES) {
  const g = newGame('TARGET', 'Host');
  g.script = 'horrorsPlus';
  g.players = roles.map((role, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    id: id(i + 1),
    role,
    shown: role,
  }));
  P(g, EXECUTIONER).charge = id(DOCTOR);
  g.phase = phase;
  g.night = 2;
  g.day = phase === 'night' ? 1 : 2;
  hms(g);
  if (phase === 'night') {
    g.nightChoiceTasks = [];
    while (view(g, host, 1, NOW).tasks.some((t) => !t.done))
      run(g, { action: 'nightSkip' });
  }
  g.history = [];
  g.messages = [];
  return g;
}
/** Settles what waits, with the first name each required pick offers. */
function settle(g: Game) {
  while (pendingDeath(g)) {
    const { fields } = view(g, host, 1, NOW).controls.find(
      (c) => c.action === 'resolveDeath',
    )!;
    run(g, {
      ...Object.fromEntries(
        fields.map((f) => [
          f.key,
          f.value || (f.options?.find((o) => o.value)?.value ?? ''),
        ]),
      ),
      action: 'resolveDeath',
      death: pendingDeath(g)!.id,
    });
  }
}
/** The night's one attack, settled as the Storyteller does. */
function killed(g: Game, n: number) {
  enqueueDeath(g, id(n), 'Monster', { by: 'monster', ready: true });
  settle(g);
  assert.equal(P(g, n).alive, false);
}
const asked = (g: Game) =>
  view(g, host, 1, NOW).controls.filter((c) => c.action === 'newTarget');
const give = (g: Game, n: number, more: object = {}) =>
  run(g, {
    action: 'newTarget',
    player: id(EXECUTIONER),
    target: id(n),
    ...more,
  });
const told = (g: Game) =>
  g.messages.filter((m) => m.to === id(EXECUTIONER)).map((m) => m.text);
const charge = (g: Game) => P(g, EXECUTIONER).charge;

void test('a target killed at night is replaced before the morning opens', () => {
  const g = table('night');
  killed(g, DOCTOR);
  assert.throws(
    () => run(g, { action: 'dawn' }),
    /Choose a new target for P3 \(Executioner\) first/,
  );
  const [control] = asked(g);
  const field = (key: string) => control.fields.find((f) => f.key === key)!;
  assert.equal(field('player').value, id(EXECUTIONER));
  // Not the Horror, the Executioner, the Jester or the dead.
  assert.deepEqual(
    field('target').options!.map((o) => o.value),
    [id(VIGILANTE), id(JUDGE), id(7), id(8)],
  );
  assert.equal(field('target').value, '', 'nothing is filled in');
  give(g, JUDGE);
  assert.equal(charge(g), id(JUDGE));
  assert.deepEqual(asked(g), []);
  run(g, { action: 'dawn' });
  assert.notEqual(g.phase, 'night');
});

void test('one tap at dawn carries the new target with the deaths', () => {
  const g = table('night');
  enqueueDeath(g, id(DOCTOR), 'Wraith', { by: 'wraith' });
  const open = dawnPlan(g, NO_CHOICES, NOW)!;
  assert.deepEqual(
    open.targets!.map((t) => [t.player, t.ask.value]),
    [[id(EXECUTIONER), '']],
  );
  const send = (picks: object) =>
    run(g, {
      action: 'announceDawn',
      night: g.night,
      deaths: [id(DOCTOR)],
      ...NO_CHOICES,
      picks,
    });
  assert.throws(() => send({}), /Choose P3’s new target/);
  assert.equal(g.phase, 'night');
  assert.throws(() => send({ [id(EXECUTIONER)]: { target: id(JESTER) } }));
  assert.equal(charge(g), id(DOCTOR));
  send({ [id(EXECUTIONER)]: { target: id(8) } });
  assert.equal(charge(g), id(8));
  assert.notEqual(g.phase, 'night');
  assert.equal(told(g).length, 1);
});

void test('a target killed by day can be replaced at once, and must be by the next morning', () => {
  for (const kill of [
    (g: Game) =>
      run(g, {
        action: 'vigilante',
        player: id(VIGILANTE),
        target: id(DOCTOR),
        outcome: 'kill',
        override: true,
      }),
    (g: Game) => {
      // A Vengeful player who was executed takes the target along.
      P(g, JUDGE).curse = 'vengeful';
      run(g, { action: 'overridePhase', phase: 'dayReview' });
      run(g, { action: 'execute', target: id(JUDGE) });
      settle(g);
      const me = { id: id(JUDGE), host: false };
      run(g, { action: 'hagDeclare', target: id(DOCTOR) }, me);
    },
  ]) {
    const g = table('discussion');
    kill(g);
    settle(g);
    assert.equal(P(g, DOCTOR).alive, false);
    assert.equal(asked(g).length, 1, 'the pick is there by day');
    const later = structuredClone(g);
    give(g, 8);
    assert.equal(charge(g), id(8));

    // The day may go on without it, but not the next morning.
    later.phase = 'night';
    later.night = 3;
    later.nightChoiceTasks = [];
    while (view(later, host, 1, NOW).tasks.some((t) => !t.done))
      run(later, { action: 'nightSkip' });
    assert.throws(() => run(later, { action: 'dawn' }), /new target/);
    give(later, 8);
    run(later, { action: 'dawn' });
  }
});

void test('two targets in one game are both replaced', () => {
  const g = table('night');
  killed(g, DOCTOR);
  give(g, JUDGE);
  killed(g, JUDGE);
  assert.equal(asked(g).length, 1);
  give(g, VIGILANTE);
  assert.deepEqual(
    told(g).map((t) => t.split('.')[0]),
    ['Your target is P5', 'Your target is P4'],
  );
});

void test('a target who leaves the table is replaced', () => {
  const g = table('discussion');
  removeMember(g, host, id(DOCTOR), NOW);
  assert.ok(P(g, DOCTOR).alive && P(g, DOCTOR).departed);
  assert.equal(asked(g).length, 1);
  give(g, JUDGE);
  assert.equal(charge(g), id(JUDGE));
});

void test('a target the Storyteller marks dead by hand is replaced', () => {
  const g = table('discussion');
  const p = P(g, DOCTOR);
  run(g, {
    action: 'edit',
    player: p.id,
    name: p.name,
    role: p.role,
    shown: p.shown,
    alive: false,
  });
  assert.equal(p.alive, false);
  assert.equal(asked(g).length, 1);
});

void test('executing the target is a win and asks for nothing; so is executing the new one', () => {
  const execution = (g: Game, n: number) => {
    run(g, { action: 'overridePhase', phase: 'dayReview' });
    run(g, { action: 'execute', target: id(n) });
    settle(g);
  };
  const first = table('discussion');
  execution(first, DOCTOR);
  assert.deepEqual(first.hms!.travelerWins, [id(EXECUTIONER)]);
  assert.deepEqual(asked(first), []);

  const g = table('night');
  killed(g, DOCTOR);
  give(g, 8);
  run(g, { action: 'dawn' });
  execution(g, 8);
  assert.deepEqual(g.hms!.travelerWins, [id(EXECUTIONER)]);
  assert.deepEqual(asked(g), []);
});

void test('a dead Executioner, one who has won and one with nobody left get none', () => {
  // Both die in one night, in either order.
  for (const order of [
    [DOCTOR, EXECUTIONER],
    [EXECUTIONER, DOCTOR],
  ]) {
    const g = table('night');
    for (const n of order) killed(g, n);
    assert.deepEqual(awaitingTarget(g), []);
    run(g, { action: 'dawn' });
  }
  const won = table('night');
  hms(won).travelerWins = [id(EXECUTIONER)];
  killed(won, DOCTOR);
  assert.deepEqual(awaitingTarget(won), []);

  const last = table('night', ['monster', 'doctor', 'executioner', 'jester']);
  enqueueDeath(last, id(DOCTOR), 'Wraith', { by: 'wraith', ready: true });
  settle(last);
  assert.deepEqual(asked(last), []);
  run(last, { action: 'dawn' });
});

void test('a target lost before the table knew this rule asks for nothing', () => {
  const g = table('night');
  P(g, DOCTOR).alive = false;
  assert.deepEqual(awaitingTarget(g), []);
  run(g, { action: 'dawn' });
});

void test('the Jester is never a target, whatever is overridden', () => {
  const g = table('night');
  killed(g, DOCTOR);
  for (const n of [JESTER, EXECUTIONER, DOCTOR])
    assert.throws(() => give(g, n, { override: true }));
  // The Horror is the Storyteller's to allow, as in setup.
  assert.throws(() => give(g, MONSTER));
  give(g, MONSTER, { override: true });
  assert.equal(charge(g), id(MONSTER));

  // On the Seats page, too.
  const seats = table('discussion');
  const me = P(seats, EXECUTIONER);
  const edit = (n: number, more: object = {}) =>
    run(seats, {
      action: 'edit',
      player: me.id,
      name: me.name,
      role: me.role,
      shown: me.shown,
      charge: id(n),
      ...more,
    });
  for (const n of [JESTER, EXECUTIONER])
    assert.throws(() => edit(n, { override: true }));
  assert.equal(charge(seats), id(DOCTOR));
  assert.deepEqual(told(seats), []);
  edit(JUDGE);
  assert.equal(charge(seats), id(JUDGE));
  assert.deepEqual(told(seats), [
    'Your target is P5. You win if your target is executed.',
  ]);
  // Saving the seat again says nothing new.
  edit(JUDGE);
  assert.equal(told(seats).length, 1);
});

void test('only the Executioner learns of the change, from one private message', () => {
  const g = table('night');
  killed(g, DOCTOR);
  tick(g, NOW);
  const others = ROLES.map((_, i) => i + 1).filter((n) => n !== EXECUTIONER);
  const pages = (x: Game) => others.map((n) => JSON.stringify(seen(x, n)));
  const before = pages(g);
  const messages = g.messages.length;
  const log = g.log.filter((l) => l.public).length;
  give(g, JUDGE);
  assert.deepEqual(pages(g), before);
  assert.equal(g.log.filter((l) => l.public).length, log);
  const [message, ...more] = g.messages.slice(messages);
  assert.deepEqual(more, []);
  assert.equal(message.to, id(EXECUTIONER));
  assert.equal(message.card!.title, 'Your new target');
  assert.match(JSON.stringify(seen(g, EXECUTIONER)), /Your new target/);
  // Nobody but the Storyteller can give one.
  assert.throws(() =>
    execute(
      g,
      { id: id(EXECUTIONER), host: false },
      { action: 'newTarget', player: id(EXECUTIONER), target: id(4) },
      NOW,
    ),
  );
});
