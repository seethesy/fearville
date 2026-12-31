import test from 'node:test';
import assert from 'node:assert/strict';
import type { Game } from '../lib/game/types.ts';
import { execute, tasks } from '../lib/game/engine.ts';
import { dawnPlan } from '../lib/game/engine/announce.ts';
import { enqueueDeath, pendingDeath } from '../lib/game/hms.ts';
import { deriveResult } from '../lib/social/derive.ts';
import { automaticWinner } from '../lib/game/engine/lifecycle.ts';
import { view } from '../lib/game/view.ts';
import {
  P,
  choose,
  clock,
  dayExecute,
  deaths,
  finishNight,
  game,
  host,
  lastMessage,
  later,
  resolve,
  step,
  toNight,
  upTo,
} from './celestials.ts';

// Isis brings the first three to die back at dawn. They die when she does.

// Seat 1 Isis, 2 Halo, 3 Insomniac, 4 Stargazer, 5 Astronaut, 6 Quasar,
// 7 Astrophage, 8 Phobos, 9 Shinigami.
const NILE = [
  'isis',
  'halo',
  'insomniac',
  'stargazer',
  'astronaut',
  'quasar',
  'astrophage',
  'phobos',
  'grimreaper',
];
const table = (roles = NILE) => {
  const g = game(roles);
  finishNight(g);
  return g;
};
const seat = (g: Game, n: number) => ({ id: P(g, n).id, host: false });
const alive = (g: Game) => g.players.filter((p) => p.alive).map((p) => p.seat);
const back = (g: Game) =>
  g.hms!.revived?.map((r) => g.players.find((p) => p.id === r.player)!.seat) ??
  [];
const won = (g: Game) => !!g.hms!.travelerWins?.includes(P(g, 1).id);
/** A day with these executed, then the night and its dawn. */
function day(g: Game, executed?: number) {
  toNight(g, executed);
  finishNight(g);
}
/** Kills these players in the night that runs, one after another. */
function killTonight(g: Game, ...seats: number[]) {
  while (tasks(g).some((t) => !t.done)) step(g);
  for (const n of seats)
    enqueueDeath(g, P(g, n).id, 'testing', { ready: true });
  while (pendingDeath(g)) deaths(g);
}
/** The Shinigami reaps these players by day. */
function reap(g: Game, ...seats: number[]) {
  for (const n of seats) P(g, n).marked = true;
  execute(g, seat(g, 9), { action: 'reap', confirm: true }, later());
  while (pendingDeath(g)) deaths(g);
}
const control = (g: Game) =>
  view(g, host, 1, clock).controls.find((c) => c.action === 'isisRevives');

void test('the first three to die return at the dawn after their death, whatever their team', () => {
  const g = table();
  toNight(g, 7);
  assert.equal(P(g, 7).alive, false, 'not before the dawn');
  finishNight(g);
  assert.equal(P(g, 7).alive, true);
  assert.equal(P(g, 7).publicAlive, true);
  assert.equal(P(g, 7).role, 'astrophage');
  assert.equal(lastMessage(g, 1), 'You revived P7.');
  // By night: the town never hears of a death that is undone.
  toNight(g);
  killTonight(g, 2);
  finishNight(g);
  assert.equal(P(g, 2).alive, true);
  assert.deepEqual(g.dawnAnnouncement!.names, []);
  day(g, 5);
  assert.deepEqual(back(g), [7, 2, 5]);
  assert.equal(won(g), true);
  // The fourth stays dead.
  day(g, 3);
  assert.equal(P(g, 3).alive, false);
  assert.deepEqual(back(g), [7, 2, 5]);
});

void test('she wins only once all three are alive together, and keeps the win', () => {
  const g = table();
  day(g, 2);
  // The second death of the same player is not undone.
  toNight(g, 2);
  finishNight(g);
  assert.equal(P(g, 2).alive, false);
  day(g, 3);
  day(g, 4);
  assert.deepEqual(back(g), [2, 3, 4]);
  assert.equal(won(g), false, 'P2 is dead');
  g.hms!.dawnChanges.push({
    id: 'priest',
    kind: 'revive',
    player: P(g, 2).id,
    role: 'halo',
    by: P(g, 6).id,
  });
  day(g);
  assert.equal(won(g), true);
  assert.match(
    g.log.map((l) => l.text).join('\n'),
    /P1 \(Isis\) meets their goal: all three players they revived are alive\./,
  );
  assert.doesNotMatch(
    g.log
      .filter((l) => l.public)
      .map((l) => l.text)
      .join('\n'),
    /Isis|goal|reviv/,
  );
  dayExecute(g, 1);
  execute(g, host, { action: 'end', winner: 'evil' }, later());
  assert.equal(g.winner, 'Evil · Travelers: P1 (Isis) also win');
  const isis = deriveResult(g, 1, 2)!.seats[0];
  assert.deepEqual([isis.role, isis.team, isis.won], ['isis', 'neutral', true]);
});

void test('an executed Isis takes everyone she revived with her in the same step', () => {
  const g = table();
  day(g, 7);
  day(g, 2);
  const form = () => {
    execute(
      g,
      host,
      { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
      later(),
    );
    return view(g, host, 1, clock);
  };
  form();
  const said = g.messages.length;
  execute(
    g,
    host,
    {
      action: 'execute',
      target: P(g, 1).id,
      resolve: true,
      override: true,
      reason: 'testing',
    },
    later(),
  );
  assert.deepEqual(alive(g), [3, 4, 5, 6, 8, 9]);
  assert.equal(pendingDeath(g), null);
  // The town hears who died, never why.
  const heard = g.messages
    .slice(said)
    .filter((m) => m.to === 'all')
    .map((m) => m.text);
  assert.deepEqual(heard, ['P7 dies.', 'P2 dies.']);
  assert.doesNotMatch(
    g.log
      .filter((l) => l.public)
      .map((l) => l.text)
      .join('\n'),
    /Isis/,
  );
  // Nobody comes back after her.
  toNight(g);
  finishNight(g);
  assert.deepEqual(alive(g), [3, 4, 5, 6, 8, 9]);
});

void test('the winner is worked out after all of them have died', () => {
  const g = table();
  day(g, 2);
  day(g, 3);
  for (const n of [4, 5, 6, 7, 8]) P(g, n).alive = P(g, n).publicAlive = false;
  assert.equal(automaticWinner(g), '');
  dayExecute(g, 1);
  assert.deepEqual(alive(g), [9]);
  assert.equal(automaticWinner(g), 'Evil');
});

void test('killed in the night, she takes them with her before the dawn', () => {
  const g = table();
  day(g, 2);
  toNight(g);
  killTonight(g, 1);
  assert.deepEqual(alive(g), [3, 4, 5, 6, 7, 8, 9]);
  finishNight(g);
  assert.deepEqual(g.dawnAnnouncement!.names, ['P1', 'P2']);
});

void test('what prevents a death protects a player from hers too', () => {
  const g = table(['isis', 'halo', 'celestial', ...NILE.slice(3)]);
  day(g, 7);
  g.players[1].alive = g.players[1].publicAlive = false;
  g.hms!.isis = { [P(g, 1).id]: [{ player: P(g, 2).id, act: 'x' }] };
  day(g);
  assert.deepEqual(back(g), [7, 2]);
  dayExecute(g, 1);
  assert.equal(P(g, 2).alive, true, 'the Celestial keeps the Halo alive');
  assert.equal(P(g, 7).alive, false);
});

void test('a reap of four with two lives left asks the Storyteller for two', () => {
  const g = table();
  day(g, 7);
  reap(g, 2, 3, 4, 5);
  const ask = control(g)!;
  assert.equal(ask.waiting, true);
  assert.deepEqual(
    ask.fields
      .filter((f) => f.type === 'select')
      .map((f) => [f.label, f.options!.map((o) => o.label), f.value]),
    ['First', 'Second'].map((nth) => [
      `${nth} player Isis revives`,
      ['P2', 'P3', 'P4', 'P5'],
      '',
    ]),
  );
  // The dawn waits for the pick.
  toNight(g);
  while (tasks(g).some((t) => !t.done)) step(g);
  const dawn = () => execute(g, host, { action: 'dawn' }, later());
  assert.throws(dawn, /Choose who P1 \(Isis\) revives first\./);
  const pick = (a: number, b: number) =>
    execute(
      g,
      host,
      { action: 'isisRevives', revives1: P(g, a).id, revives2: P(g, b).id },
      later(),
    );
  assert.throws(() => pick(3, 3), /two different of the players/);
  assert.throws(() => pick(3, 6), /two different of the players/);
  assert.throws(
    () =>
      execute(
        g,
        seat(g, 1),
        {
          action: 'isisRevives',
          revives1: P(g, 2).id,
          revives2: P(g, 3).id,
        },
        later(),
      ),
    /Only the Storyteller/,
  );
  pick(5, 3);
  assert.equal(control(g), undefined);
  dawn();
  assert.deepEqual(alive(g), [1, 3, 5, 6, 7, 8, 9]);
  assert.equal(won(g), true);
});

void test('too many deaths in one night are picked from on the dawn screen', () => {
  const g = table();
  day(g, 7);
  day(g, 6);
  toNight(g);
  while (tasks(g).some((t) => !t.done && t.key !== 'deaths')) step(g);
  const kill = [P(g, 2).id, P(g, 3).id];
  const choices = { kill, spare: [], picks: {} };
  const open = dawnPlan(g, choices, later())!;
  assert.deepEqual(
    open.targets!.map((t) => [t.player, t.title, t.text]),
    [
      [
        P(g, 1).id,
        'Who does Isis revive?',
        'is Isis and can bring back only 1 of P2, P3.',
      ],
    ],
  );
  assert.equal(open.missing, 'Choose who P1 (Isis) revives first.');
  const picks = { [P(g, 1).id]: { revives1: P(g, 3).id } };
  const plan = dawnPlan(g, { ...choices, picks }, later())!;
  assert.equal(plan.missing, null);
  assert.deepEqual(plan.returns, [P(g, 3).id]);
  assert.deepEqual(plan.announced, [P(g, 2).id]);
  execute(
    g,
    host,
    {
      action: 'announceDawn',
      night: g.night,
      ...choices,
      picks,
      deaths: plan.announced,
    },
    later(),
  );
  assert.deepEqual([P(g, 2).alive, P(g, 3).alive], [false, true]);
  assert.equal(lastMessage(g, 1), 'You revived P3.');
});

void test('a player who dies while she is feared stays dead and costs no life', () => {
  const g = table();
  P(g, 1).poisoned = true;
  toNight(g, 2);
  finishNight(g);
  assert.equal(P(g, 2).alive, false);
  for (const n of [3, 4, 5]) day(g, n);
  assert.deepEqual(back(g), [3, 4, 5]);
  assert.equal(won(g), true);
  // Feared as she dies, she takes nobody with her.
  P(g, 1).poisoned = true;
  dayExecute(g, 1);
  assert.deepEqual(alive(g), [3, 4, 5, 6, 7, 8, 9]);
});

void test('whoever waits for the dawn stays dead when she dies first', () => {
  const g = table();
  toNight(g, 2);
  killTonight(g, 1);
  finishNight(g);
  assert.equal(P(g, 2).alive, false);
  assert.deepEqual(back(g), []);
});

void test('a Horror is never brought back and does not count', () => {
  const g = table();
  toNight(g, 9);
  finishNight(g);
  assert.equal(P(g, 9).alive, false);
  for (const n of [2, 3, 4]) day(g, n);
  assert.deepEqual(back(g), [2, 3, 4]);
});

void test('a player the Priest revives on the same dawn returns once, and counts', () => {
  const g = table(['isis', 'halo', 'priest', ...NILE.slice(3)]);
  toNight(g, 2);
  choose(g, 3, { target: P(g, 2).id });
  upTo(g, 'priest');
  resolve(g);
  finishNight(g);
  assert.equal(P(g, 2).alive, true);
  assert.equal(
    g.messages.filter(
      (m) => m.to === P(g, 2).id && /returned to life/.test(m.text),
    ).length,
    1,
  );
  assert.equal(lastMessage(g, 1), 'You revived P2.');
  assert.deepEqual(back(g), [2, 2]);
});

void test('nothing in a public page or the revived player’s own names Isis', () => {
  const g = table();
  g.messages = [];
  day(g, 2);
  toNight(g);
  killTonight(g, 3);
  finishNight(g);
  for (const n of [2, 3])
    assert.ok(
      g.messages.some(
        (m) =>
          m.to === P(g, n).id &&
          m.text.startsWith('You have returned to life.'),
      ),
    );
  for (const n of [2, 3, 4, 5, 6, 7, 8, 9])
    assert.doesNotMatch(
      JSON.stringify(view(g, seat(g, n), 1, clock)),
      /Isis|isis|You revived/,
      `seat ${n}`,
    );
  // The Quasar's list has only visits, and nobody made one here.
  assert.doesNotMatch(lastMessage(g, 6), /P1 visited/);
});

void test('the Shinigami is offered the players she revived as free marks', () => {
  const g = table();
  day(g, 2);
  toNight(g);
  const also = view(g, seat(g, 9), 1, clock).nightChoice!.also!;
  assert.deepEqual(also.players, [P(g, 2).id]);
});

void test('the Storyteller reads what her ability does before a death', () => {
  const g = table();
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  const note = () => {
    const c = view(g, host, 1, clock).controls.find(
      (x) => x.action === 'resolveDeath',
    )!;
    g.hms!.deathQueue = [];
    return c.description!;
  };
  enqueueDeath(g, P(g, 2).id, 'testing', { ready: true });
  assert.match(note(), /P1 \(Isis\) brings P2 back at the next dawn\./);
  day(g, 2);
  enqueueDeath(g, P(g, 1).id, 'testing', { ready: true });
  assert.match(
    note(),
    /P2 came back to life through P1 \(Isis\) and will die too\./,
  );
});
