import test from 'node:test';
import assert from 'node:assert/strict';
import { type Curse, type Game } from '../lib/game/types.ts';
import { execute, tasks } from '../lib/game/engine.ts';
import { dawnPlan } from '../lib/game/engine/announce.ts';
import { NO_CHOICES } from '../lib/game/dawn-plan.ts';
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
  later,
  resolve,
  step,
  toNight,
} from './celestials.ts';

// What the town learns at dawn beside who died: the Comet's results.

const ROLES = [
  'astronaut',
  'comet',
  'halo',
  'polestar',
  'priest',
  'eclipse',
  'astrophage',
  'dreameater',
];
const seen = (g: Game, seat: number) =>
  view(g, { id: P(g, seat).id, host: false }, 1, clock);
const announced = (g: Game) =>
  g.messages.filter((m) => m.to === 'all').map((m) => m.text);
/** A Comet in seat 2 visits this seat; the night stops at their task. */
function visited(seat: number, curses: Record<number, Curse> = {}) {
  const g = game(ROLES, curses);
  choose(g, 2, { target: P(g, seat).id });
  while (tasks(g).find((t) => !t.done)?.role !== 'comet') step(g);
  return g;
}
/** The night runs out and the town wakes. */
function morning(g: Game) {
  finishNight(g);
  return g;
}

for (const [who, seat, word, curses] of [
  ['an Evil player', 7, 'Evil', {}],
  ['a Good player', 3, 'Good', {}],
  ['a Sinful Villager', 3, 'Evil', { 2: 'sinful' }],
] as const)
  void test(`at dawn everyone learns that the Comet visited ${who}`, () => {
    const g = morning(visited(seat, curses));
    const line = `The Comet has identified P${seat} as ${word}.`;
    assert.deepEqual(announced(g).slice(-1), [line]);
    assert.ok(g.log.some((l) => l.public && l.text === line));
    for (const p of g.players)
      assert.deepEqual(
        view(g, { id: p.id, host: false }, 1, clock).dawnAnnouncement?.comets,
        [
          {
            player: P(g, seat).id,
            name: `P${seat}`,
            alignment: word.toLowerCase(),
          },
        ],
        p.name,
      );
    toNight(g);
    assert.ok(!tasks(g).some((t) => t.role === 'comet'), 'once per game');
    finishNight(g);
    assert.equal(g.dawnAnnouncement!.comets, undefined);
  });

void test('a Traveler is announced as Neutral', () => {
  const g = visited(3);
  P(g, 3).role = 'executioner';
  morning(g);
  assert.equal(announced(g).at(-1), 'The Comet has identified P3 as Neutral.');
});

void test('the alignment is the one of the visit, not of the dawn', () => {
  const g = visited(3);
  resolve(g);
  P(g, 3).role = 'astrophage';
  morning(g);
  assert.equal(announced(g).at(-1), 'The Comet has identified P3 as Good.');
});

void test('before the dawn only the Comet and the Storyteller know of it', () => {
  const g = visited(7);
  const others = [1, 3, 4, 5, 6, 7, 8];
  const before = others.map((n) => JSON.stringify(seen(g, n)));
  resolve(g);
  assert.equal(lastMessage(g, 2), 'At dawn everyone learns P7’s alignment.');
  // Who is awake changes when a task ends; nothing here names the Comet.
  for (const [i, n] of others.entries()) {
    const now = JSON.stringify(seen(g, n));
    assert.equal(/P7’s alignment|identified/.test(now), false, `seat ${n}`);
    assert.equal(
      now.split('omet').length,
      before[i].split('omet').length,
      `seat ${n}`,
    );
  }
});

void test('the line follows the deaths, whoever of the two died', () => {
  for (const dead of [2, 7]) {
    const g = visited(7);
    resolve(g);
    P(g, dead).alive = false;
    P(g, dead).nightDeath = g.night;
    finishNight(g);
    assert.deepEqual(g.dawnAnnouncement!.names, [`P${dead}`]);
    assert.equal(P(g, dead).publicAlive, false);
    assert.equal(announced(g).at(-1), 'The Comet has identified P7 as Evil.');
  }
});

void test('for a Comet whose ability fails the Storyteller picks the answer', () => {
  const g = visited(7, { 1: 'drunk' });
  const task = tasks(g).find((t) => !t.done)!;
  assert.throws(
    () =>
      execute(
        g,
        host,
        {
          action: 'night',
          task: task.key,
          target: P(g, 7).id,
          choiceId: g.nightChoices![task.key].id,
        },
        after(g),
      ),
    /ability fails tonight/,
  );
  assert.equal(P(g, 2).used, false, 'a refusal spends nothing');
  assert.throws(
    () => resolve(g, { info: 'not Evil' }),
    /Good, Evil or Neutral/,
  );
  resolve(g, { info: 'Neutral' });
  assert.equal(P(g, 2).used, true);
  assert.equal(lastMessage(g, 2), 'At dawn everyone learns P7’s alignment.');
  finishNight(g);
  assert.equal(announced(g).at(-1), 'The Comet has identified P7 as Neutral.');
});

void test('the Storyteller reads the sentence before announcing the dawn', () => {
  const g = visited(7);
  resolve(g);
  while (tasks(g).some((t) => !t.done && t.key !== 'deaths')) step(g);
  assert.deepEqual(dawnPlan(g, NO_CHOICES, clock)!.comets, [
    { player: P(g, 7).id, name: 'P7', alignment: 'evil' },
  ]);
});

void test('undoing the dawn takes the announcement back', () => {
  const g = visited(7);
  resolve(g);
  while (tasks(g).some((t) => !t.done)) step(g);
  execute(g, host, { action: 'dawn' }, after(g));
  assert.equal(g.dawnAnnouncement!.comets!.length, 1);
  execute(g, host, { action: 'undo' }, later());
  assert.equal(g.phase, 'night');
  assert.equal(seen(g, 1).dawnAnnouncement, null);
  // As with every undo, what was already sent stays among the messages.
  assert.equal(g.dawnAnnouncement?.comets, undefined);
  execute(g, host, { action: 'dawn' }, after(g));
  assert.equal(announced(g).at(-1), 'The Comet has identified P7 as Evil.');
});

void test('a table saved before the alignment was kept still announces it', () => {
  const g = visited(3);
  resolve(g);
  g.hms!.comet = [{ player: P(g, 3).id, evil: false }];
  morning(g);
  assert.equal(announced(g).at(-1), 'The Comet has identified P3 as Good.');
});
