import test from 'node:test';
import assert from 'node:assert/strict';
import { roleNameNow, type Game } from '../lib/game/types.ts';
import { automaticWinner, execute, tasks, tick } from '../lib/game/engine.ts';
import { enqueueDeath, pendingDeath } from '../lib/game/hms.ts';
import { settledFields } from '../lib/game/rules/settled.ts';
import { knownMarks } from '../lib/game/rules/shared.ts';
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
// 7 Sunlight, 8 Quasar, 9 Astrophage, 10 Shinigami.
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
  for (const n of [1, 2, 4, 9]) {
    const page = JSON.stringify(view(g, seat(g, n), 1, clock));
    // A hint of the Priest's says that a revived player may be marked again.
    assert.doesNotMatch(page.replaceAll('may be marked again', ''), /marked/i);
  }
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
void test('nothing tells the Shinigami that a mark failed, until the reap kills nobody', () => {
  const g = returned();
  choose(g, 10, { target: P(g, 2).id, also: [P(g, 1).id] });
  P(g, 10).poisoned = true;
  const h = returned();
  choose(h, 10, { target: P(h, 2).id, also: [P(h, 1).id] });
  for (const x of [g, h]) finishNight(x);
  assert.deepEqual(
    g.players.filter((p) => p.marked),
    [],
  );
  const reapControl = (x: Game) =>
    JSON.stringify(
      view(x, seat(x, 10), 1, clock).controls.find((c) => c.action === 'reap'),
    );
  assert.match(reapControl(g), /Marked: P1, P2\./);
  assert.equal(reapControl(g), reapControl(h));
  // Nor does the list of whom they may mark on the next night.
  for (const x of [g, h]) toNight(x);
  const offer = (x: Game) => {
    const { options, also } = view(x, seat(x, 10), 1, clock).nightChoice!;
    return [
      options.filter((o) => !o.eligible).map((o) => o.name),
      also?.players.length,
    ];
  };
  assert.deepEqual(offer(g), offer(h));
  // The Storyteller sees both: no mark, and what the Shinigami believes.
  upTo(g, 'grimreaper');
  assert.match(
    view(g, host, 1, clock).controls.find((c) => c.action === 'night')!
      .description!,
    /Not marked, though P10 believes so: P1, P2\./,
  );
  for (const x of [g, h]) {
    finishNight(x);
    assert.equal(
      execute(x, seat(x, 10), { action: 'reap', confirm: true }, later()),
      'You reap your marks.',
    );
  }
  doomed(h);
  assert.deepEqual([P(h, 1).alive, P(h, 2).alive], [false, false]);
  assert.equal(pendingDeath(g), null);
  assert.deepEqual([P(g, 1).alive, P(g, 2).alive], [true, true]);
  assert.equal(reapControl(g), undefined, 'every mark is gone, as they see it');
});
void test('a mark they believe in falls away with that player', () => {
  const g = game(MARKED);
  choose(g, 10, { target: P(g, 2).id });
  P(g, 10).poisoned = true;
  finishNight(g);
  assert.deepEqual(
    knownMarks(g, P(g, 10)).map((p) => p.name),
    ['P2'],
  );
  toNight(g, 2);
  finishNight(g);
  assert.deepEqual(knownMarks(g, P(g, 10)), []);
  assert.equal(g.hms!.sentMarks, undefined);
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
// 7 Sunlight, 8 Quasar, 9 Astrophage, 10 Solar Eclipse.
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
    dayReview: (g) =>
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
  const g = darkened(1);
  for (let i = 3; i < 10; i++) P(g, i).alive = false;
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

// ---------------------------------------------------------------- Dreameater

// Seat 1 Halo, 2 Insomniac, 3 Stargazer, 4 Priest, 5 Astronaut, 6 Comet,
// 7 Sunlight, 8 Quasar, 9 Astrophage, 10 Dreameater.
const DREAMT = [...MARKED.slice(0, 9), 'dreameater'];
const guess = (g: Game, ...rows: [number, string][]) =>
  choose(g, 10, {
    guesses: rows.map(([n, role]) => ({ player: P(g, n).id, role })),
  });
function dreaming(curses: Parameters<typeof game>[1] = {}) {
  const g = game(DREAMT, curses);
  finishNight(g);
  toNight(g);
  return g;
}

void test('everyone a Dreameater guesses right dies, and the dawn names them all', () => {
  const g = dreaming({ 0: 'sinful' });
  choose(g, 8, {});
  // The real role, whatever their curse.
  guess(g, [1, 'halo'], [5, 'astronaut'], [6, 'comet']);
  upTo(g, 'dreameater');
  resolve(g);
  assert.equal(lastMessage(g, 10), 'Your guesses are recorded.');
  finishNight(g);
  assert.deepEqual(g.dawnAnnouncement!.names, ['P1', 'P5', 'P6']);
  assert.equal(P(g, 10).misses ?? 0, 0);
});
void test('two right and one wrong: two die, one miss is counted, and all three were visits', () => {
  const g = game(DREAMT);
  choose(g, 3, { target: P(g, 2).id });
  finishNight(g);
  toNight(g);
  choose(g, 8, {});
  guess(g, [2, 'priest'], [1, 'halo'], [5, 'astronaut']);
  finishNight(g);
  assert.deepEqual(alive(g), [2, 3, 4, 6, 7, 8, 9, 10]);
  assert.equal(P(g, 10).misses, 1);
  const said = (n: number) =>
    g.messages
      .filter((m) => m.to === P(g, n).id)
      .map((m) => m.text)
      .join('\n');
  assert.match(said(2), /P10/, 'the Insomniac was visited');
  assert.match(said(3), /P10/, 'the Stargazer watched them');
  assert.match(lastMessage(g, 8), /P10 visited P1, P2 and P5/);
});
void test('the third wrong guess of the game kills the Dreameater after the night’s other deaths', () => {
  const g = dreaming();
  guess(g, [2, 'priest'], [3, 'priest']);
  finishNight(g);
  assert.equal(P(g, 10).misses, 2);
  assert.equal(automaticWinner(g), '');
  toNight(g);
  guess(g, [2, 'priest'], [1, 'halo'], [5, 'astronaut']);
  upTo(g, 'dreameater');
  resolve(g);
  assert.deepEqual(
    g.hms!.deathQueue.map(
      (d) => P(g, g.players.findIndex((p) => p.id === d.player) + 1).name,
    ),
    ['P1', 'P5', 'P10'],
  );
  finishNight(g);
  assert.deepEqual(
    [P(g, 1).alive, P(g, 5).alive, P(g, 10).alive],
    [false, false, false],
  );
  assert.equal(automaticWinner(g), 'Good');
});
void test('a protected player outlives a right guess, which is no miss', () => {
  const g = dreaming();
  guess(g, [1, 'halo']);
  P(g, 1).protected = true;
  finishNight(g);
  assert.deepEqual([P(g, 1).alive, P(g, 10).misses ?? 0], [true, 0]);
});
void test('an impaired Dreameater kills nobody and misses nothing, but was there', () => {
  const g = dreaming();
  choose(g, 8, {});
  guess(g, [1, 'halo'], [2, 'priest']);
  P(g, 10).poisoned = true;
  finishNight(g);
  assert.equal(alive(g).length, 10);
  assert.equal(P(g, 10).misses ?? 0, 0);
  assert.equal(lastMessage(g, 10), 'Your guesses are recorded.');
  assert.match(lastMessage(g, 8), /P10 visited P1 and P2/);
});
void test('one guess on the player Phobos sits on spoils the night’s guesses', () => {
  const g = dreaming();
  g.hms!.phobos = [{ player: P(g, 9).id, target: P(g, 2).id, night: g.night }];
  guess(g, [1, 'halo'], [2, 'priest']);
  finishNight(g);
  assert.equal(P(g, 1).alive, true);
  assert.equal(P(g, 10).misses ?? 0, 0);
});
void test('no guess, one guess and too many: what the night card takes', () => {
  const g = dreaming();
  const prompt = view(g, seat(g, 10), 1, clock).nightChoice!;
  assert.equal(prompt.guesses, 'free');
  assert.equal(prompt.options.filter((o) => o.eligible).length, 9);
  assert.throws(() => guess(g), /at least one guess, or pass/);
  assert.throws(
    () => guess(g, [1, 'halo'], [1, 'priest']),
    /one character per player/,
  );
  assert.throws(() => guess(g, [10, 'dreameater']), /one character per player/);
  choose(g, 10, { pass: true });
  finishNight(g);
  assert.equal(alive(g).length, 10);
  // One guess is told as one.
  toNight(g);
  guess(g, [1, 'halo']);
  finishNight(g);
  assert.equal(lastMessage(g, 10), 'Your guess is recorded.');
  assert.equal(P(g, 1).alive, false);
});
void test('the Storyteller sees each guess and may change it', () => {
  const g = dreaming();
  guess(g, [1, 'priest'], [5, 'astronaut']);
  upTo(g, 'dreameater');
  const step = view(g, host, 1, clock).controls.find(
    (c) => c.action === 'night',
  )!;
  const value = (key: string) => step.fields.find((f) => f.key === key)?.value;
  assert.deepEqual(
    [value('g1player'), value('g1role'), value('g2role')],
    [P(g, 1).id, 'priest', 'astronaut'],
  );
  assert.throws(
    () => resolve(g, { g3player: P(g, 1).id, g3role: 'halo' }),
    /Guess each player once/,
  );
  // Theirs corrected, one taken out and another put in.
  resolve(g, {
    g1role: 'halo',
    g2player: '',
    g2role: '',
    g3player: P(g, 6).id,
    g3role: 'comet',
  });
  finishNight(g);
  assert.deepEqual(g.dawnAnnouncement!.names, ['P1', 'P6']);
});

// --------------------------------------------------------------- small tables

const TOWN = ['halo', 'insomniac', 'stargazer', 'astrologist', 'comet'];
/** A table of `n` with this Horror in the last seat. */
const table = (n: number, horror: string) =>
  game([...TOWN, 'astronaut', 'astrophage'].slice(0, n - 1).concat(horror));
const acts = (g: Game) =>
  tasks(g).some((t) => t.player === g.players.at(-1)!.id);
const WAITS = /With 7 or fewer players, your first visit is on Night 2\./;

for (const horror of ['grimreaper', 'solareclipse'])
  void test(`the ${horror} stays in on Night 1 at tables of 7 or fewer`, () => {
    for (const n of [5, 6, 7]) {
      const g = table(n, horror);
      assert.equal(acts(g), false, `${n} players`);
      const own = view(g, seat(g, n), 1, clock);
      assert.equal(own.nightChoice, null);
      assert.match(own.nightNote!, WAITS);
      assert.match(
        view(g, host, 1, clock).nightNote!,
        /the Horror’s first visit is on Night 2/,
      );
      // Nobody else is told, and their night runs as long.
      for (let i = 1; i < n; i++) {
        const other = view(g, seat(g, i), 1, clock);
        assert.equal(other.nightNote, null);
        assert.equal(other.nightChoiceDeadline, own.nightChoiceDeadline);
      }
      finishNight(g);
      assert.equal(alive(g).length, n);
      assert.ok(g.players.every((p) => !p.marked && !p.poisoned));
      assert.equal(falls(g), undefined);
      toNight(g);
      assert.equal(acts(g), true);
      assert.equal(view(g, seat(g, n), 1, clock).nightNote, null);
    }
    const eight = game([...TOWN, 'astronaut', 'polestar', horror]);
    assert.equal(acts(eight), true);
    assert.equal(view(eight, seat(eight, 8), 1, clock).nightNote, null);
  });
void test('how many started is what counts, not who is left', () => {
  // Eight started, and one of them leaves on Day 1.
  const g = game([...TOWN, 'astronaut', 'polestar', 'grimreaper']);
  assert.equal(acts(g), true);
  P(g, 1).departed = true;
  P(g, 1).alive = false;
  assert.equal(acts(g), true);
  // Six started; one leaves in Night 1 and it stays a small table.
  const small = table(6, 'grimreaper');
  P(small, 1).departed = true;
  assert.equal(acts(small), false);
});
void test('a table saved before the count was kept goes on as it began', () => {
  const g = table(5, 'grimreaper');
  delete g.hms!.startPlayers;
  assert.equal(acts(g), true);
  assert.equal(view(g, seat(g, 5), 1, clock).nightNote, null);
});
