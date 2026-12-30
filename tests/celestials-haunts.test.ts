import test from 'node:test';
import assert from 'node:assert/strict';
import { type Game } from '../lib/game/types.ts';
import { execute, tasks } from '../lib/game/engine.ts';
import { nightAnswer } from '../lib/game/rules/night-answer.ts';
import { settledFields } from '../lib/game/rules/settled.ts';
import { view } from '../lib/game/view.ts';
import {
  P,
  after,
  choose,
  clock,
  finishNight,
  game,
  host,
  lastMessage,
  resolve,
  step,
  toNight,
} from './celestials.ts';

// The Haunts of Divine Celestials whose abilities touch other abilities.

const upTo = (g: Game, role: string) => {
  while (tasks(g).find((t) => !t.done)!.role !== role) step(g);
  return tasks(g).find((t) => !t.done)!;
};
/** What the Storyteller's current night step says. */
const says = (g: Game) =>
  view(g, host, 1, clock).controls.find((c) => c.action === 'night')!
    .description!;

/** Whether the app could finish this step by itself. */
const resolves = (g: Game, t: { key: string }) => {
  try {
    const fields = settledFields(
      g,
      tasks(g).find((x) => x.key === t.key)!,
    );
    execute(
      structuredClone(g),
      host,
      { ...fields, action: 'night', task: t.key },
      after(g),
    );
    return true;
  } catch {
    return false;
  }
};

// -------------------------------------------------------------------- Phobos

const SAT_ON = [
  'halo',
  'insomniac',
  'stargazer',
  'comet',
  'astronaut',
  'phobos',
  'illomen',
  'grimreaper',
];
void test('everyone else who visits Phobos’s player is feared, whatever their team', () => {
  const g = game(SAT_ON);
  choose(g, 6, { target: P(g, 5).id });
  choose(g, 7, { target: P(g, 5).id, pick: 'sinful' });
  choose(g, 4, { target: P(g, 5).id });
  choose(g, 1, { target: P(g, 5).id });
  choose(g, 8, { target: P(g, 5).id });
  assert.equal(
    tasks(g).find((t) => !t.key.endsWith('info'))!.role,
    'phobos',
    'before anyone else visits',
  );
  upTo(g, 'illomen');
  resolve(g);
  assert.equal(P(g, 7).poisoned, true, 'a Haunt');
  // The Storyteller settles what a feared Halo is told.
  const halo = upTo(g, 'halo');
  assert.match(says(g), /P1 is feared by Phobos for visiting P5/);
  assert.equal(settledFields(g, halo) && resolves(g, halo), false);
  const answer = nightAnswer(g, halo)!;
  assert.deepEqual([answer.fearedAt, answer.fearedBy], [[5], 'Phobos']);
  resolve(g, { info: '2' });
  assert.equal(P(g, 1).poisoned, true, 'a Villager');
  assert.match(lastMessage(g, 1), /^2 of P5/);
  upTo(g, 'grimreaper');
  assert.match(says(g), /P8 is feared by Phobos for visiting P5/);
  resolve(g);
  assert.equal(P(g, 8).poisoned, true, 'the Horror');
  assert.equal(P(g, 5).poisoned, false, 'not the player sat on');
  assert.equal(P(g, 6).poisoned, false, 'nor Phobos');
  finishNight(g);
  assert.equal(P(g, 5).marked, undefined, 'the Horror’s mark failed');
  assert.equal(P(g, 5).curse, undefined, 'and the Haunt’s curse');
  for (const seat of [1, 4, 7, 8])
    assert.equal(P(g, seat).poisoned, false, `P${seat} until dawn only`);
  // Nobody is told who feared them, nor Phobos who came.
  const caught = [1, 4].map((n) => P(g, n).id);
  assert.ok(
    !g.messages.some(
      (m) => caught.includes(m.to) && /Phobos|feared/.test(m.text),
    ),
  );
  assert.equal(lastMessage(g, 6), 'You sit on P5.');
});
void test('visitors to anyone else are unaffected', () => {
  const g = game(SAT_ON);
  choose(g, 6, { target: P(g, 5).id });
  choose(g, 1, { target: P(g, 4).id });
  choose(g, 8, { target: P(g, 2).id });
  upTo(g, 'halo');
  assert.doesNotMatch(says(g), /Phobos/);
  resolve(g);
  assert.equal(P(g, 1).poisoned, false);
  finishNight(g);
  assert.equal(P(g, 2).marked, true);
});
for (const [name, picked, sent, feared] of [
  ['onto Phobos’s player is feared', 4, 5, true],
  ['away from Phobos’s player is not', 5, 4, false],
] as const)
  void test(`a visitor sent ${name}`, () => {
    const g = game(SAT_ON);
    finishNight(g);
    toNight(g);
    // A Nightmare haunts the Halo and moves their visit.
    Object.assign(g.hms!, {
      nightmare: {
        player: P(g, 2).id,
        bound: P(g, 1).id,
        used: true,
        night: 1,
      },
      nightmareRedirectTarget: P(g, sent).id,
      nightmareRedirectNight: g.night,
    });
    choose(g, 6, { target: P(g, 5).id });
    choose(g, 1, { target: P(g, picked).id });
    upTo(g, 'halo');
    resolve(g);
    assert.equal(P(g, 1).poisoned, feared);
  });
void test('the Stargazer and the Insomniac still see Phobos and the feared', () => {
  const g = game(SAT_ON);
  choose(g, 3, { target: P(g, 2).id });
  finishNight(g);
  toNight(g);
  choose(g, 6, { target: P(g, 2).id });
  choose(g, 1, { target: P(g, 2).id });
  choose(g, 8, { target: P(g, 2).id });
  finishNight(g);
  assert.match(lastMessage(g, 3), /P2 was visited tonight by: P6, P1, P8\./);
  assert.match(lastMessage(g, 2), /P1, P6( and|,) P8|P6, P1( and|,) P8/);
});
void test('an impaired Phobos fears nobody and is told the same', () => {
  const g = game(SAT_ON);
  P(g, 6).poisoned = true;
  P(g, 6).poisonUntil = 1;
  choose(g, 6, { target: P(g, 5).id });
  choose(g, 1, { target: P(g, 5).id });
  upTo(g, 'halo');
  assert.doesNotMatch(says(g), /Phobos/);
  resolve(g);
  assert.equal(P(g, 1).poisoned, false);
  assert.equal(lastMessage(g, 6), 'You sit on P5.');
});
void test('Phobos picks another living player', () => {
  const g = game(SAT_ON);
  assert.throws(() => choose(g, 6, { target: P(g, 6).id }), /eligible/);
  finishNight(g);
  toNight(g, 5);
  assert.throws(() => choose(g, 6, { target: P(g, 5).id }), /eligible/);
  choose(g, 6, { target: P(g, 1).id });
});
void test('a Good visitor is still feared by a Black Hole of a saved table', () => {
  const g = game(SAT_ON.with(5, 'necromancer'));
  g.hms!.blackhole = { target: P(g, 5).id, night: 1 };
  choose(g, 1, { target: P(g, 5).id });
  choose(g, 8, { target: P(g, 5).id });
  const halo = upTo(g, 'halo');
  assert.deepEqual(nightAnswer(g, halo)!.fearedAt, [5]);
  assert.equal(nightAnswer(g, halo)!.fearedBy, 'the Black Hole');
  resolve(g, { info: '1' });
  upTo(g, 'grimreaper');
  resolve(g);
  assert.equal(P(g, 1).poisoned, true);
  assert.equal(P(g, 8).poisoned, false);
});
