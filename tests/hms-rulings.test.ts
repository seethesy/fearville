// Cases that the Divine Celestials role cards describe
// (lib/game/hms/rulings.ts) and no other test plays.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../lib/game/engine.ts';
import { pendingDeath } from '../lib/game/hms.ts';
import { trueAnswer } from '../lib/game/hms/oracle-bank.ts';
import { astrologistOptions, fearUntilDawn } from '../lib/game/rules/shared.ts';
import type { Game } from '../lib/game/types.ts';
import {
  P,
  choose,
  deaths,
  finishNight,
  game,
  host,
  lastMessage,
  later,
  resolve,
  toNight,
  upTo,
} from './celestials.ts';

const seat = (g: Game, n: number) => ({ id: P(g, n).id, host: false });

// Seat 1 Halo, 2 Insomniac, 3 Stargazer, 4 Astrologist, 5 Priest, 6 Phobos,
// 7 Comet, 8 Shinigami.
const SKY = [
  'halo',
  'insomniac',
  'stargazer',
  'astrologist',
  'priest',
  'phobos',
  'comet',
  'grimreaper',
];

void test('Insomniac: a neighbor who visited them counts, one who visited only themselves does not', () => {
  for (const [target, visitors, out] of [
    [2, 'P1', 1],
    [1, 'nobody', 0],
  ] as const) {
    const g = game(SKY);
    choose(g, 1, { target: P(g, target).id });
    choose(g, 3, { target: P(g, 4).id });
    choose(g, 6, { target: P(g, 5).id });
    finishNight(g);
    assert.match(
      lastMessage(g, 2),
      new RegExp(`Visited by: ${visitors}\\. .*: ${out + 1}\\.`),
      'the Stargazer is the other neighbor, and went out',
    );
  }
});

void test('Phobos: the player they visit is not feared, not even a Halo who visits themselves', () => {
  const g = game(SKY);
  choose(g, 1, { target: P(g, 1).id });
  choose(g, 3, { target: P(g, 1).id });
  choose(g, 6, { target: P(g, 1).id });
  finishNight(g);
  assert.equal(lastMessage(g, 1), '1 of P1’s living neighbors is Evil.');
});

void test('Halo: they can be one of the neighbors, and a Sinful Halo counts', () => {
  const g = game(SKY, { 0: 'sinful' });
  choose(g, 1, { target: P(g, 2).id });
  upTo(g, 'halo');
  resolve(g);
  assert.equal(lastMessage(g, 1), '1 of P2’s living neighbors is Evil.');
});

void test('Astrologist: a dead player’s role can be picked, a Fractured one only as dealt', () => {
  const g = game(SKY, { 6: 'fractured' }, 'oracle');
  P(g, 5).alive = P(g, 5).publicAlive = false;
  const roles = astrologistOptions(g, P(g, 4));
  assert.ok(roles.includes('priest'));
  assert.ok(roles.includes('comet'));
  assert.ok(!roles.includes('oracle'), 'not the other half of a Fractured one');
  assert.ok(!roles.includes('astrologist'), 'never their own');
});

void test('Stargazer: the watch holds if they were feared when they chose, and after a death', () => {
  const g = game(SKY);
  fearUntilDawn(g, P(g, 3));
  choose(g, 3, { target: P(g, 2).id });
  choose(g, 6, { target: P(g, 5).id });
  finishNight(g);
  toNight(g, 2);
  choose(g, 5, { target: P(g, 2).id });
  finishNight(g);
  assert.equal(lastMessage(g, 3), 'P2 was visited tonight by: P5.');
});

void test('Priest: who returns keeps curse and spent use, and has a last vote again', () => {
  const g = game(SKY, { 6: 'drunk' });
  choose(g, 7, { target: P(g, 1).id });
  finishNight(g);
  assert.ok(P(g, 7).used);
  toNight(g, 7);
  P(g, 7).ghost = false;
  choose(g, 5, { target: P(g, 7).id });
  finishNight(g);
  const { alive, curse, used, ghost, role } = P(g, 7);
  assert.deepEqual(
    { alive, curse, used: !!used, ghost, role },
    { alive: true, curse: 'drunk', used: true, ghost: true, role: 'comet' },
  );
});

void test('Celestial: a Vengeful player’s declaration kills no other Good player, and nobody hears why', () => {
  const g = game(
    [
      'celestial',
      'halo',
      'insomniac',
      'astronaut',
      'priest',
      'astrophage',
      'grimreaper',
    ],
    { 1: 'vengeful' },
  );
  finishNight(g);
  // Somebody else's rule let the Vengeful one die.
  P(g, 2).alive = P(g, 2).publicAlive = false;
  g.hms!.hag![P(g, 2).id] = true;
  execute(g, seat(g, 2), { action: 'hagDeclare', target: P(g, 3).id }, later());
  while (pendingDeath(g)) deaths(g);
  assert.ok(P(g, 3).alive);
  assert.equal(g.messages.at(-1)!.text, 'No one died.');
});

void test('Dreameater: a Gravedigger is still a Gravedigger, and a Loki who changed is the new role', () => {
  const g = game([
    'gravedigger',
    'loki',
    'halo',
    'insomniac',
    'astronaut',
    'stargazer',
    'astrophage',
    'necromancer',
    'dreameater',
  ]);
  const guess = (role1: string, role2: string) =>
    choose(g, 9, {
      guesses: [
        { player: P(g, 1).id, role: role1 },
        { player: P(g, 2).id, role: role2 },
      ],
    });
  finishNight(g);
  toNight(g, 3);
  choose(g, 1, { target: P(g, 3).id });
  finishNight(g);
  toNight(g);
  choose(g, 2, { target: P(g, 3).id });
  finishNight(g);
  assert.equal(P(g, 2).role, 'halo');
  toNight(g);
  guess('halo', 'loki');
  finishNight(g);
  assert.deepEqual([P(g, 1).alive, P(g, 2).alive], [true, true]);
  assert.equal(P(g, 9).misses, 2);
  toNight(g);
  guess('gravedigger', 'halo');
  finishNight(g);
  assert.deepEqual([P(g, 1).alive, P(g, 2).alive], [false, false]);
  assert.ok(P(g, 9).alive);
});

void test('Solar Eclipse: its fear lasts into the day, so a declaration in Discovery fails and is spent', () => {
  const g = game([
    'polestar',
    'halo',
    'insomniac',
    'astronaut',
    'priest',
    'stargazer',
    'astrophage',
    'solareclipse',
  ]);
  choose(g, 8, { target: P(g, 1).id });
  finishNight(g);
  assert.equal(g.phase, 'discovery');
  execute(
    g,
    seat(g, 1),
    { action: 'polestar', target: P(g, 2).id, confirm: true },
    later(),
  );
  execute(g, host, { action: 'ruleClaim' }, later());
  assert.equal(g.messages.at(-1)!.text, 'Nothing happens.');
  assert.equal(P(g, 1).used, true);
});

void test('Oracle: seats next to each other and within 2 are counted over the dead', () => {
  const g = game(SKY);
  const ask = (n: number, id: string) => trueAnswer(g, P(g, n), { id });
  // Phobos sits in seat 6 and the Shinigami in seat 8.
  assert.equal(ask(4, 'evilPair'), 'No');
  P(g, 7).alive = P(g, 7).publicAlive = false;
  assert.equal(ask(4, 'evilPair'), 'No', 'a dead player still sits between');
  P(g, 1).alive = P(g, 1).publicAlive = false;
  assert.equal(ask(2, 'horrorNear'), 'Yes');
  assert.equal(ask(3, 'horrorNear'), 'No', 'three seats away');
});
