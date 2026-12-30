import test from 'node:test';
import assert from 'node:assert/strict';
import { roleNameNow, type Game } from '../lib/game/types.ts';
import { execute, tasks } from '../lib/game/engine.ts';
import { pendingDeath } from '../lib/game/hms.ts';
import { settledFields } from '../lib/game/rules/settled.ts';
import { view } from '../lib/game/view.ts';
import { seatStatuses } from '../lib/game/view/seats.ts';
import {
  P,
  after,
  choose,
  clock,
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

// The Horrors of Divine Celestials: whom they mark, fear, guess and kill.

const seat = (g: Game, n: number) => ({ id: P(g, n).id, host: false });
const alive = (g: Game) => g.players.filter((p) => p.alive).map((p) => p.seat);
const labels = (g: Game, n: number) =>
  seatStatuses(g, P(g, n)).map((s) => s.label);
const doomed = (g: Game) => {
  while (pendingDeath(g)) deaths(g);
};

// ---------------------------------------------------------------- Shinigami

// Seat 1 Halo, 2 Insomniac, 3 Stargazer, 4 Priest, 5 Astronaut, 6 Comet,
// 7 Polestar, 8 Quasar, 9 Astrophage, 10 Shinigami.
const MARKED = [
  'halo',
  'insomniac',
  'stargazer',
  'priest',
  'astronaut',
  'comet',
  'polestar',
  'quasar',
  'astrophage',
  'grimreaper',
];
const reap = (g: Game) => {
  execute(g, seat(g, 10), { action: 'reap', confirm: true }, later());
  doomed(g);
};
/** P1 was executed and the Priest brought them back; it is the night after. */
function returned() {
  const g = game(MARKED);
  finishNight(g);
  toNight(g, 1);
  choose(g, 4, { target: P(g, 1).id });
  finishNight(g);
  assert.equal(P(g, 1).alive, true);
  toNight(g);
  return g;
}

void test('the Shinigami holds any number of marks and one reap kills them all', () => {
  const g = game(MARKED);
  for (const n of [1, 2, 3, 5, 6]) {
    choose(g, 10, { target: P(g, n).id });
    finishNight(g);
    toNight(g);
  }
  // Nobody is marked twice.
  assert.throws(() => choose(g, 10, { target: P(g, 5).id }), /eligible player/);
  finishNight(g);
  assert.deepEqual(
    g.players.filter((p) => p.marked).map((p) => p.seat),
    [1, 2, 3, 5, 6],
  );
  reap(g);
  assert.deepEqual(alive(g), [4, 7, 8, 9, 10]);
  assert.ok(g.players.every((p) => !p.marked));
});
void test('a revived player is offered as a free mark beside the visit, which nobody sees', () => {
  const g = returned();
  const prompt = view(g, seat(g, 10), 1, clock).nightChoice!;
  assert.deepEqual(prompt.also?.players, [P(g, 1).id]);
  choose(g, 10, { target: P(g, 2).id, also: [P(g, 1).id] });
  choose(g, 8, {});
  upTo(g, 'grimreaper');
  assert.match(
    view(g, host, 1, clock).tasks.find((t) => t.key.startsWith('grimreaper'))!
      .sent!,
    /P2 · free: P1/,
  );
  resolve(g);
  const visits = g.hms!.visits.filter((v) => v.from === P(g, 10).id);
  assert.deepEqual(
    visits.map((v) => v.to),
    [P(g, 2).id],
    'one visit',
  );
  assert.equal(lastMessage(g, 10), 'You mark P2 and P1.');
  finishNight(g);
  // The Quasar learns who everybody visited.
  assert.match(lastMessage(g, 8), /P10 visited P2/);
  assert.doesNotMatch(lastMessage(g, 8), /P10[^.]*P1\b/);
  assert.deepEqual(
    [labels(g, 1), labels(g, 2)].map((l) => l.at(-1)),
    ['Marked (free)', 'Marked'],
  );
  // Only the Shinigami and the Storyteller know of any mark.
  for (const n of [1, 2, 4, 9])
    assert.doesNotMatch(
      JSON.stringify(view(g, seat(g, n), 1, clock)),
      /[Mm]arked/,
    );
  assert.match(
    view(g, seat(g, 10), 1, clock).controls.find((c) => c.action === 'reap')!
      .description!,
    /Marked: P1, P2\./,
  );
  // Both are marked now: no free mark is left to offer.
  toNight(g);
  assert.equal(view(g, seat(g, 10), 1, clock).nightChoice!.also, undefined);
  upTo(g, 'grimreaper');
  const step = view(g, host, 1, clock).controls.find(
    (c) => c.action === 'night',
  )!;
  assert.ok(!step.fields.some((f) => f.key.startsWith('also_')));
  assert.match(step.description!, /Marked already: P1 \(free\), P2\./);
});
void test('a free mark needs no visit that night', () => {
  const g = returned();
  assert.throws(() => choose(g, 10, { also: [] }), /at least one player/);
  assert.throws(
    () => choose(g, 10, { also: [P(g, 2).id] }),
    /eligible player/,
    'P2 never died',
  );
  choose(g, 10, { also: [P(g, 1).id] });
  upTo(g, 'grimreaper');
  // The app finishes this step alone, with nobody visited.
  const task = tasks(g).find((t) => !t.done)!;
  execute(
    g,
    host,
    { ...settledFields(g, task)!, action: 'night', task: task.key },
    after(g),
  );
  assert.ok(!g.hms!.visits.some((v) => v.from === P(g, 10).id));
  finishNight(g);
  assert.equal(P(g, 1).marked, true);
  // A death takes the mark with it, and it does not come back with them.
  reap(g);
  assert.deepEqual([P(g, 1).alive, P(g, 1).marked], [false, false]);
});
void test('no revived player, no free mark', () => {
  const g = game(MARKED);
  assert.equal(view(g, seat(g, 10), 1, clock).nightChoice!.also, undefined);
  assert.throws(() => choose(g, 10, {}), /eligible player/);
});
void test('an impaired Shinigami loses the free marks too, and by day the reap', () => {
  const g = returned();
  choose(g, 10, { target: P(g, 2).id, also: [P(g, 1).id] });
  P(g, 10).poisoned = true;
  finishNight(g);
  assert.ok(g.players.every((p) => !p.marked));
  P(g, 1).marked = P(g, 2).marked = true;
  P(g, 10).poisoned = true;
  reap(g);
  assert.ok(P(g, 1).alive && P(g, 2).alive);
  assert.ok(g.players.every((p) => !p.marked));
});
void test('a kept recap names the Shinigami as the role is called now', () => {
  assert.equal(roleNameNow('Grim Reaper'), 'Shinigami');
});
