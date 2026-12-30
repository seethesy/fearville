// The Celestials who learn once per game or by asking: the Prophet.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Curse, Game } from '../lib/game/types.ts';
import { execute, tasks, nightChoiceTask } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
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

/** The open task confirmed as the form stands, with no answer picked. */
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
