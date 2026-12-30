// The Celestials who learn once per game or by asking: the Prophet and the
// Quasar.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Curse, Game } from '../lib/game/types.ts';
import { execute, tasks, nightChoiceTask } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { sentLine } from '../lib/game/view/night-lines.ts';
import { visitPair } from '../lib/game/night-answers.ts';
import {
  after,
  choose,
  clock,
  finishNight,
  game,
  host,
  lastMessage,
  later,
  P,
  resolve,
  toNight,
  upTo,
} from './celestials.ts';

const named = (...roles: string[]) => ({
  guesses: roles.map((role) => ({ player: '', role })),
});
const field = (g: Game, key: string) =>
  view(g, host, 1, clock)
    .controls.find((c) => c.action === 'night')!
    .fields.find((f) => f.key === key);
const values = (g: Game, key: string) =>
  field(g, key)!.options!.map((o) => o.value);

/** The open task confirmed as the player chose, with no answer picked. */
const unsettled = (g: Game) => {
  const t = tasks(g).find((x) => !x.done)!;
  return execute(
    g,
    host,
    { action: 'night', task: t.key, choiceId: g.nightChoices?.[t.key]?.id },
    after(g),
  );
};

// ---------------------------------------------------------------- Prophet

const SEERS = [
  'eclipse',
  'astronaut',
  'insomniac',
  'prophet',
  'halo',
  'polestar',
  'nightmare',
  'miasma',
];
/** The Prophet in seat 4 has named three roles; it is their turn. */
function foretold(roles: string[], curses: Record<number, Curse> = {}) {
  const g = game(SEERS, curses);
  choose(g, 4, named(...roles));
  upTo(g, 'prophet');
  return g;
}

void test('the Prophet names three different Villager roles, never their own', () => {
  const g = game(SEERS);
  const prompt = view(
    g,
    { id: P(g, 4).id, host: false },
    1,
    clock,
  ).nightChoice!;
  assert.equal(prompt.guesses, 'roles');
  assert.equal(prompt.guessRoles!.count, 3);
  assert.equal(prompt.optional, true);
  assert.equal(prompt.count, 0);
  assert.ok(
    prompt.guessRoles!.roles.includes('gravedigger'),
    'a role not in play',
  );
  assert.ok(!prompt.guessRoles!.roles.includes('prophet'));
  assert.ok(!prompt.guessRoles!.roles.includes('nightmare'));
  for (const wrong of [
    ['halo', 'halo', 'eclipse'],
    ['halo', 'eclipse'],
    ['halo', 'eclipse', 'prophet'],
    ['halo', 'eclipse', 'miasma'],
    ['halo', 'eclipse', 'insomniac', 'polestar'],
  ])
    assert.throws(() => choose(g, 4, named(...wrong)), /3 different roles/);
  choose(g, 4, named('halo', 'eclipse', 'comet'));
});

void test('one right guess fills itself in', () => {
  const g = foretold(['halo', 'comet', 'gravedigger']);
  assert.equal(field(g, 'learn')!.value, 'halo:' + P(g, 5).id);
  resolve(g);
  assert.equal(lastMessage(g, 4), 'P5 is the Halo.');
  assert.equal(P(g, 4).used, true);
  // Spent: no step and no choice on any later night, until a Rite.
  finishNight(g);
  toNight(g);
  assert.ok(!tasks(g).some((t) => t.role === 'prophet'));
  assert.equal(nightChoiceTask(g, P(g, 4).id), null);
  finishNight(g);
  P(g, 4).used = false;
  toNight(g);
  assert.ok(tasks(g).some((t) => t.role === 'prophet'));
});

void test('with several right guesses the Storyteller picks one', () => {
  const g = foretold(['halo', 'insomniac', 'comet']);
  assert.equal(field(g, 'learn')!.value, '');
  assert.deepEqual(values(g, 'learn'), [
    '',
    'insomniac:' + P(g, 3).id,
    'halo:' + P(g, 5).id,
  ]);
  assert.throws(() => resolve(g), /which of their right guesses/);
  // Neither a miss nor another role is one of them.
  for (const learn of ['none', 'halo:' + P(g, 3).id])
    assert.throws(() => resolve(g, { learn }), /right guesses/);
  assert.throws(
    () => resolve(g, { learn: 'polestar:' + P(g, 6).id }),
    /which of their right guesses/,
  );
  resolve(g, { learn: 'insomniac:' + P(g, 3).id });
  assert.equal(lastMessage(g, 4), 'P3 is the Insomniac.');
  assert.ok(!/two|2 of|several/.test(lastMessage(g, 4)));
});

void test('a dead player still has their role; one who left does not', () => {
  const g = game(SEERS);
  finishNight(g);
  toNight(g, 5);
  choose(g, 4, named('halo', 'comet', 'oracle'));
  upTo(g, 'prophet');
  resolve(g);
  assert.equal(lastMessage(g, 4), 'P5 is the Halo.');
  const left = foretold(['halo', 'comet', 'oracle']);
  P(left, 5).departed = true;
  resolve(left);
  assert.match(lastMessage(left, 4), /None of the three/);
});

void test('with no right guess the Prophet is told so, and it is spent', () => {
  const g = foretold(['comet', 'oracle', 'quasar']);
  resolve(g);
  assert.equal(
    lastMessage(g, 4),
    'None of the three roles you named is in play.',
  );
  assert.equal(P(g, 4).used, true);
  // The Storyteller's own record of the night keeps the names.
  assert.ok(g.log.some((l) => /named Comet, Oracle, Quasar/.test(l.text)));
});

void test('a Prophet who passes keeps the prophecy', () => {
  const g = game(SEERS);
  choose(g, 4, { pass: true });
  upTo(g, 'prophet');
  resolve(g);
  assert.match(lastMessage(g, 4), /keep your prophecy/);
  assert.ok(!P(g, 4).used);
});

void test('an impaired Prophet is told what the Storyteller settles', () => {
  const g = foretold(['halo', 'comet', 'oracle'], { 3: 'drunk' });
  // Nothing is filled in, and an unsettled answer is refused.
  assert.throws(() => unsettled(g), /ability fails tonight/);
  assert.equal(field(g, 'learn')!.value, '');
  assert.throws(
    () => resolve(g, { learn: 'comet', learnplayer: 'nobody' }),
    /one of the roles they named/,
  );
  resolve(g, { learn: 'comet', learnplayer: P(g, 7).id });
  assert.equal(lastMessage(g, 4), 'P7 is the Comet.');
  assert.equal(P(g, 4).used, true, 'spent even when it fails');
  const other = foretold(['halo', 'comet', 'oracle'], { 3: 'drunk' });
  resolve(other, { learn: 'none' });
  assert.match(lastMessage(other, 4), /None of the three/);
});

void test('an Amnesiac Prophet is offered every Villager role', () => {
  const g = game(SEERS, { 3: 'amnesiac' });
  const prompt = view(
    g,
    { id: P(g, 4).id, host: false },
    1,
    clock,
  ).nightChoice!;
  assert.ok(prompt.guessRoles!.roles.includes('prophet'));
  assert.ok(!/Prophet|Villager roles you think/.test(prompt.label ?? ''));
});

void test('a saved prophecy still brings its two deaths on Night 2', () => {
  const g = game(SEERS);
  finishNight(g);
  g.hms!.prophecy = { night: 2, players: [P(g, 4).id, P(g, 3).id] };
  toNight(g);
  assert.deepEqual(
    g.hms!.deathQueue.map((d) => [d.player, d.cause, d.night]),
    [
      [P(g, 4).id, 'the prophecy', true],
      [P(g, 3).id, 'the prophecy', true],
    ],
  );
  choose(g, 1, { target: P(g, 3).id });
  finishNight(g);
  assert.equal(P(g, 4).alive, false);
  assert.equal(P(g, 3).alive, true, 'the Eclipse saves the neighbor');
  assert.equal(g.hms!.prophecy, undefined);
});

void test('undo takes a prophecy back', () => {
  const g = foretold(['halo', 'comet', 'oracle']);
  resolve(g);
  execute(g, host, { action: 'undo' }, later());
  assert.ok(!P(g, 4).used);
  resolve(g);
  assert.equal(lastMessage(g, 4), 'P5 is the Halo.');
});

// ----------------------------------------------------------------- Quasar

const WALKERS = [
  'quasar',
  'halo',
  'eclipse',
  'insomniac',
  'astronaut',
  'polestar',
  'blackhole',
  'supernova',
];
/** The Quasar's turn on Night 2, with only these visits made. */
function out(
  went: [from: number, to: number, hidden?: boolean][],
  curses: Record<number, Curse> = {},
) {
  const g = game(WALKERS, curses);
  finishNight(g);
  toNight(g);
  choose(g, 1, {});
  upTo(g, 'quasar');
  g.hms!.visits = went.map(([from, to, hidden]) => ({
    from: P(g, from).id,
    to: P(g, to).id,
    role: P(g, from).role,
    ...(hidden && { hidden }),
  }));
  return g;
}

void test('the Quasar learns every visit of the night once, after all of them', () => {
  const g = game(WALKERS);
  finishNight(g);
  toNight(g);
  choose(g, 1, {});
  choose(g, 2, { target: P(g, 4).id });
  choose(g, 3, { target: P(g, 2).id });
  choose(g, 7, { target: P(g, 6).id });
  choose(g, 8, { target: P(g, 3).id, target2: P(g, 5).id });
  // The Nightmare sent the Halo to P5; the list says where they went.
  g.hms!.nightmare = { player: P(g, 7).id, bound: P(g, 2).id, used: true };
  g.hms!.nightmareRedirectTarget = P(g, 5).id;
  g.hms!.nightmareRedirectNight = g.night;
  upTo(g, 'quasar');
  assert.equal(
    sentLine(
      g,
      tasks(g).find((t) => t.role === 'quasar')!,
    ),
    'to use it tonight',
  );
  assert.deepEqual(
    tasks(g)
      .filter((t) => !t.done)
      .map((t) => t.role),
    ['quasar', 'deaths'],
  );
  resolve(g);
  assert.equal(
    lastMessage(g, 1),
    [
      'P2 visited P5.',
      'P3 visited P2.',
      'P7 visited P6.',
      'P8 visited P3 and P5.',
      'Visited nobody: P1, P4, P5, P6.',
    ].join('\n'),
  );
  // Nobody else is told, and it is not a visit of the Quasar's own.
  const text = lastMessage(g, 1);
  assert.equal(g.messages.filter((m) => m.text === text).length, 1);
  assert.ok(!g.hms!.visits.some((v) => v.from === P(g, 1).id));
  finishNight(g);
  toNight(g);
  assert.ok(!tasks(g).some((t) => t.role === 'quasar'), 'once per game');
});

void test('a hidden visit does not show, and no role or effect is named', () => {
  const g = out([
    [2, 3],
    [8, 4, true],
    // A visit turned back onto its own visitor.
    [6, 6],
  ]);
  resolve(g);
  assert.equal(
    lastMessage(g, 1),
    'P2 visited P3.\nVisited nobody: P1, P3, P4, P5, P6, P7, P8.',
  );
});

void test('a Quasar who passes keeps it, and a night with no visits is an answer', () => {
  const g = game(WALKERS);
  choose(g, 1, { pass: true });
  upTo(g, 'quasar');
  resolve(g);
  assert.match(lastMessage(g, 1), /save your ability/);
  assert.ok(!P(g, 1).used);
  finishNight(g);
  toNight(g);
  choose(g, 1, {});
  upTo(g, 'quasar');
  g.hms!.visits = [];
  resolve(g);
  assert.equal(
    lastMessage(g, 1),
    'Visited nobody: P1, P2, P3, P4, P5, P6, P7, P8.',
  );
});

void test('an impaired Quasar is told the list the Storyteller settled', () => {
  const g = out(
    [
      [2, 3],
      [7, 3],
    ],
    { 0: 'drunk' },
  );
  const { answer } = view(g, host, 1, clock).nightConfirmation!;
  assert.equal(answer!.fails, true);
  const pair = (from: number, to: number) =>
    visitPair(P(g, from).id, P(g, to).id);
  assert.deepEqual(answer!.truths[''].values, [pair(2, 3), pair(7, 3)]);
  assert.throws(() => unsettled(g), /ability fails tonight/);
  assert.throws(
    () => resolve(g, { info: 'P2 stayed home' }),
    /who each player/,
  );
  resolve(g, { info: [pair(2, 3), pair(4, 7), pair(4, 8)].join(';') });
  assert.equal(
    lastMessage(g, 1),
    'P2 visited P3.\nP4 visited P7 and P8.\nVisited nobody: P1, P3, P5, P6, P7, P8.',
  );
  assert.equal(P(g, 1).used, true);
});

void test('a saved Quasar with one of two checks used has none left until a Rite', () => {
  const g = game(WALKERS);
  P(g, 1).uses = 1;
  finishNight(g);
  toNight(g);
  assert.ok(!tasks(g).some((t) => t.role === 'quasar'));
  assert.equal(nightChoiceTask(g, P(g, 1).id), null);
});
