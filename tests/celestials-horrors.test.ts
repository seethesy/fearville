import test from 'node:test';
import assert from 'node:assert/strict';
import { roleNameNow, type Game } from '../lib/game/types.ts';
import { automaticWinner, execute, tasks, tick } from '../lib/game/engine.ts';
import { enqueueDeath, pendingDeath } from '../lib/game/hms.ts';
import { settledFields } from '../lib/game/rules/settled.ts';
import { view } from '../lib/game/view.ts';
import { seatStatuses } from '../lib/game/view/seats.ts';
import { approveQuestions } from './end-day.ts';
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

// ------------------------------------------------------------- Solar Eclipse

// Seat 1 Halo, 2 Insomniac, 3 Stargazer, 4 Priest, 5 Astronaut, 6 Comet,
// 7 Polestar, 8 Quasar, 9 Astrophage, 10 Solar Eclipse.
const DARKENED = [...MARKED.slice(0, 9), 'solareclipse'];
const fall = (g: Game) => execute(g, host, { action: 'eclipseFalls' }, later());
const falls = (g: Game) =>
  view(g, host, 1, clock).controls.find((c) => c.action === 'eclipseFalls');
/** The morning after the Solar Eclipse visited `n`. */
function darkened(
  n: number,
  curses: Parameters<typeof game>[1] = {},
  roles = DARKENED,
) {
  const g = game(roles, curses);
  choose(g, roles.length, { target: P(g, n).id });
  finishNight(g);
  assert.equal(g.phase, 'discovery');
  return g;
}

void test('the Solar Eclipse fears its victim that night and the Storyteller kills them in Discovery', () => {
  const g = game(DARKENED);
  choose(g, 10, { target: P(g, 1).id });
  choose(g, 1, { target: P(g, 9).id });
  upTo(g, 'halo');
  assert.equal(P(g, 1).poisoned, true, 'feared before they learn anything');
  // The Storyteller settles what an impaired Halo is told.
  assert.match(
    view(g, host, 1, clock).controls.find((c) => c.action === 'night')!
      .description!,
    /[Ii]mpaired|[Ff]eared/,
  );
  finishNight(g);
  assert.deepEqual(g.dawnAnnouncement!.names, [], 'nobody dies at dawn');
  assert.deepEqual([P(g, 1).alive, P(g, 1).poisoned], [true, true]);
  assert.match(falls(g)!.title, /P1 dies now/);
  assert.equal(falls(g)!.waiting, true);
  assert.ok(labels(g, 1).includes('Dies in Discovery'));

  fall(g);
  assert.deepEqual([P(g, 1).alive, P(g, 1).poisoned], [false, false]);
  assert.equal(g.phase, 'discovery', 'the talk goes on');
  assert.ok(g.messages.some((m) => m.to === 'all' && m.text === 'P1 dies.'));
  assert.equal(falls(g), undefined);
  assert.throws(() => fall(g), /Nobody is waiting to die/);
  // Only the Storyteller reads whose work it was.
  for (const n of [1, 2, 9])
    assert.doesNotMatch(
      JSON.stringify(view(g, seat(g, n), 1, clock)),
      /\bP1\b[^"]*Solar Eclipse|Solar Eclipse[^"]*\bP1\b/,
    );
});
void test('the morning shows nobody who will die, the victim included', () => {
  const g = darkened(2);
  const other = darkened(3);
  for (const n of [1, 2, 3, 6, 9]) {
    const page = JSON.stringify(view(g, seat(g, n), 1, clock));
    assert.doesNotMatch(page, /eclipsed|eclipseFalls|[Dd]ies in|dies now/);
    assert.equal(labels(other, n).includes('Dies in Discovery'), n === 3);
  }
  assert.match(lastMessage(g, 10), /You darken the sun over P2\./);
});
void test('Discovery does not end without the death, however it ends', () => {
  const ends: Record<string, (g: Game) => unknown> = {
    discussion: (g) => execute(g, host, { action: 'advance' }, later()),
    nomination: (g) =>
      execute(
        g,
        host,
        { action: 'overridePhase', phase: 'nomination', reason: 'testing' },
        later(),
      ),
    // The Astrophage ends the day: nobody was asked about an execution.
    night: (g) =>
      execute(g, seat(g, 9), { action: 'astrophage', confirm: true }, later()),
  };
  for (const [phase, end] of Object.entries(ends)) {
    const g = darkened(1);
    end(g);
    assert.equal(g.phase, phase);
    assert.equal(P(g, 1).alive, false, phase);
    assert.ok(g.messages.some((m) => m.text === 'P1 dies.'));
  }
  // A table that runs by itself: at 0:00.
  const g = darkened(1);
  g.automatic = {} as Game['automatic'];
  tick(g, g.deadline!);
  assert.deepEqual([g.phase, P(g, 1).alive], ['discussion', false]);
});
void test('one who died in the night is not killed again', () => {
  const g = game(DARKENED);
  choose(g, 10, { target: P(g, 1).id });
  enqueueDeath(g, P(g, 1).id, 'testing', { night: true, ready: false });
  finishNight(g);
  assert.deepEqual(g.dawnAnnouncement!.names, ['P1']);
  assert.equal(falls(g), undefined);
  assert.equal(P(g, 1).poisoned, false);
  execute(g, host, { action: 'advance' }, later());
  assert.ok(!g.messages.some((m) => m.text === 'P1 dies.'));
});
void test('a death that something prevents ends the fear all the same', () => {
  const g = darkened(1, {}, ['halo', 'celestial', ...DARKENED.slice(2)]);
  fall(g);
  assert.deepEqual([P(g, 1).alive, P(g, 1).poisoned], [true, false]);
  toNight(g);
  assert.equal(P(g, 1).poisoned, false);
  assert.ok(!g.messages.some((m) => m.text === 'P1 dies.'));
});
void test('an impaired Solar Eclipse neither fears nor kills', () => {
  const g = game(DARKENED);
  choose(g, 10, { target: P(g, 1).id });
  P(g, 10).poisoned = true;
  finishNight(g);
  assert.equal(P(g, 1).poisoned, false);
  assert.equal(falls(g), undefined);
  assert.equal(lastMessage(g, 10), 'You darken the sun over P1.');
  execute(g, host, { action: 'advance' }, later());
  assert.equal(P(g, 1).alive, true);
});
void test('a Vengeful victim may declare at once', () => {
  const g = darkened(1, { 0: 'vengeful' });
  fall(g);
  assert.ok(
    view(g, seat(g, 1), 1, clock).controls.some(
      (c) => c.action === 'hagDeclare',
    ),
  );
  execute(g, seat(g, 1), { action: 'hagDeclare', target: P(g, 2).id }, later());
  doomed(g);
  assert.equal(P(g, 2).alive, false);
});
void test('two players left: Evil has won, and the Storyteller is told', () => {
  const g = darkened(1, {}, [
    'halo',
    'insomniac',
    'stargazer',
    'astrologist',
    'solareclipse',
  ]);
  P(g, 3).alive = P(g, 4).alive = false;
  fall(g);
  assert.equal(automaticWinner(g), 'Evil');
});
void test('a visit sent to someone else fears and kills them instead', () => {
  const g = game(DARKENED);
  choose(g, 10, { target: P(g, 1).id });
  upTo(g, 'solareclipse');
  resolve(g, { target: P(g, 2).id });
  assert.deepEqual([P(g, 1).poisoned, P(g, 2).poisoned], [false, true]);
  finishNight(g);
  assert.equal(lastMessage(g, 10), 'You darken the sun over P1.');
  fall(g);
  assert.deepEqual([P(g, 1).alive, P(g, 2).alive], [true, false]);
});
void test('a night that is skipped has no visit', () => {
  const g = darkened(1);
  fall(g);
  g.hms!.skipNight = g.night + 1;
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  approveQuestions(g, later());
  execute(
    g,
    host,
    { action: 'finishDay', override: true, reason: 'testing' },
    later(),
  );
  assert.deepEqual([g.phase, g.day], ['discovery', 2]);
  assert.equal(falls(g), undefined);
});
