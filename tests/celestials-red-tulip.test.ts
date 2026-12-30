import test from 'node:test';
import assert from 'node:assert/strict';
import type { Curse, Game } from '../lib/game/types.ts';
import { execute, tasks } from '../lib/game/engine.ts';
import { enqueueDeath, pendingDeath } from '../lib/game/hms.ts';
import { dawnPlan } from '../lib/game/engine/announce.ts';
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

// The Red Tulip: a Horror's ability that kills them shows them the curses in
// play, and they choose one to break without anybody else being told.

// Seat 1 Red Tulip, 2 Halo, 3 Insomniac, 4 Stargazer, 5 Astronaut, 6 Quasar,
// 7 Comet, 8 Astrophage, 9 Dying Star, 10 the Horror.
const TOWN = [
  'redtulip',
  'halo',
  'insomniac',
  'stargazer',
  'astronaut',
  'quasar',
  'comet',
  'astrophage',
  'dyingstar',
];
type Curses = Record<number, Curse>;
const seat = (g: Game, n: number) => ({ id: P(g, n).id, host: false });
const page = (g: Game, n: number) => view(g, seat(g, n), 1, clock);
const table = (g: Game) => view(g, host, 1, clock);
const mine = (g: Game, n = 1) =>
  page(g, n).controls.find((c) => c.action === 'redTulip');
const listed = (g: Game, n = 1) =>
  mine(g, n)
    ?.fields.find((f) => f.key === 'curse')!
    .options!.map((o) => o.value);
const storyteller = (g: Game, action: string) =>
  table(g).controls.find((c) => c.action === action);
const picks = (g: Game, curse: string, n = 1) =>
  execute(g, seat(g, n), { action: 'redTulip', curse }, later());
const lines = (g: Game) => g.log.map((l) => l.text);
const secret = (g: Game) => g.log.filter((l) => !l.public).map((l) => l.text);
const SHOWN = ['drunk', 'vengeful', 'sinful', 'fractured', 'amnesiac'];
/** The Storyteller's answer to an impaired Red Tulip's death. */
const showing = (...curses: string[]) =>
  Object.fromEntries(
    SHOWN.map((k) => ['tulip_' + k, curses.includes(k) ? 'yes' : 'no']),
  );

/** Day 1, the Red Tulip among the marks of a Shinigami. */
function reaped(
  curses: Curses = {},
  {
    also = [] as number[],
    prepare = (_: Game) => {},
    c = {},
    roles = TOWN,
  } = {},
) {
  const g = game([...roles, 'grimreaper'], curses, 'oracle');
  finishNight(g);
  prepare(g);
  for (const n of [1, ...also]) P(g, n).marked = true;
  execute(g, seat(g, 10), { action: 'reap', confirm: true }, later());
  while (pendingDeath(g)) deaths(g, c);
  return g;
}
/** Day 1, the Red Tulip about to die of the Solar Eclipse. */
function eclipsed(curses: Curses = {}) {
  const g = game([...TOWN, 'solareclipse'], curses, 'oracle');
  choose(g, 10, { target: P(g, 1).id });
  finishNight(g);
  return g;
}
const falls = (g: Game) =>
  execute(g, host, { action: 'eclipseFalls' }, later());
/** Night 2, the Dreameater having named the Red Tulip. */
function dreamt(curses: Curses = {}) {
  const g = game([...TOWN, 'dreameater'], curses, 'oracle');
  finishNight(g);
  toNight(g);
  choose(g, 10, { guesses: [{ player: P(g, 1).id, role: 'redtulip' }] });
  return g;
}

// ------------------------------------------------------------------ the deaths

void test('a reap, the Solar Eclipse and a right guess each give the list and one choice', () => {
  const curses: Curses = { 1: 'drunk', 2: 'vengeful' };
  const reap = reaped(curses);
  const sun = eclipsed(curses);
  falls(sun);
  const dream = dreamt(curses);
  finishNight(dream);
  for (const [name, g] of Object.entries({ reap, sun, dream })) {
    assert.equal(P(g, 1).alive, false, name);
    assert.deepEqual(listed(g), ['drunk', 'vengeful'], name);
    assert.equal(
      lastMessage(g, 1),
      'The Horror killed you. Curses in play: Drunk and Vengeful. Choose one to break before the next dawn.',
      name,
    );
    assert.throws(() => picks(g, 'sinful'), /from the list/);
    picks(g, 'drunk');
    assert.equal(P(g, 2).curse, undefined, name);
    assert.equal(P(g, 3).curse, 'vengeful', name);
    assert.equal(mine(g), undefined, 'one choice only');
    assert.throws(() => picks(g, 'vengeful'), /no curse to choose/);
  }
});
void test('a night’s death is told with the dawn, not before', () => {
  const g = dreamt({ 1: 'drunk' });
  while (tasks(g).some((t) => !t.done)) {
    if (pendingDeath(g)) deaths(g);
    else step(g);
  }
  while (pendingDeath(g)) deaths(g);
  assert.equal(P(g, 1).alive, false);
  assert.equal(mine(g), undefined);
  assert.doesNotMatch(lastMessage(g, 1), /Horror killed you/);
  execute(g, host, { action: 'dawn' }, later());
  assert.deepEqual(listed(g), ['drunk']);
});
void test('an execution, a Vengeful declaration, a supernova and any other death do nothing', () => {
  const killed = (kill: (g: Game) => void, curses: Curses = { 1: 'drunk' }) => {
    const g = game([...TOWN, 'grimreaper'], curses);
    finishNight(g);
    kill(g);
    assert.equal(P(g, 1).alive, false);
    assert.equal(mine(g), undefined);
    assert.equal(g.hms!.tulips, undefined);
    assert.doesNotMatch(lastMessage(g, 1), /Horror killed you/);
  };
  killed((g) => dayExecute(g, 1));
  killed((g) => {
    execute(
      g,
      seat(g, 9),
      { action: 'dyingStar', target: P(g, 1).id, confirm: true },
      later(),
    );
    execute(g, host, { action: 'ruleClaim' }, later());
  });
  killed(
    (g) => {
      enqueueDeath(g, P(g, 3).id, 'testing', { ready: true });
      deaths(g);
      execute(
        g,
        seat(g, 3),
        { action: 'hagDeclare', target: P(g, 1).id, confirm: true },
        later(),
      );
      while (pendingDeath(g)) deaths(g);
    },
    { 2: 'vengeful' },
  );
  killed((g) => {
    enqueueDeath(g, P(g, 1).id, 'testing', { ready: true });
    deaths(g);
  });
});
void test('it works once, whatever brings them back', () => {
  const g = reaped({ 1: 'drunk' });
  picks(g, 'drunk');
  Object.assign(P(g, 1), { alive: true, publicAlive: true, marked: true });
  P(g, 3).curse = 'sinful';
  execute(g, seat(g, 10), { action: 'reap', confirm: true }, later());
  while (pendingDeath(g)) deaths(g);
  assert.equal(P(g, 1).alive, false);
  assert.equal(mine(g), undefined);
});

// -------------------------------------------------------------------- the list

void test('with no living Villager cursed they are told so and choose nothing', () => {
  const g = reaped();
  assert.equal(
    lastMessage(g, 1),
    'The Horror killed you. No living Villager is cursed.',
  );
  assert.equal(mine(g), undefined);
  assert.equal(storyteller(g, 'redTulip'), undefined);
});
void test('the list names each curse once, of the living only, and never who has it', () => {
  // Seat 5 died before, and seat 4 dies of the same reap.
  const g = reaped(
    { 1: 'sinful', 2: 'sinful', 3: 'vengeful', 4: 'amnesiac' },
    {
      also: [4],
      prepare: (g) =>
        Object.assign(P(g, 5), { alive: false, publicAlive: false }),
    },
  );
  assert.deepEqual(listed(g), ['sinful']);
  const told = JSON.stringify([
    mine(g),
    page(g, 1).messages.filter((m) => /Horror killed you/.test(m.text)),
  ]);
  assert.doesNotMatch(told, /\bP[2-9]\b|two|×/);
});
void test('their own curse is not one of a living Villager', () => {
  const g = reaped({ 0: 'amnesiac' });
  assert.match(lastMessage(g, 1), /No living Villager is cursed/);
  // They are still told nothing of their role.
  assert.doesNotMatch(JSON.stringify(page(g, 1)), /redtulip|Red Tulip/);
});

// ------------------------------------------------------------------ what breaks

void test('once Drunk is broken the next answer is true and nobody hears why', () => {
  const g = reaped({ 1: 'drunk' });
  const before = g.messages.length;
  const heard = g.log.filter((l) => l.public).length;
  picks(g, 'drunk');
  assert.deepEqual(
    g.messages.slice(before).map((m) => [m.to, m.text]),
    [[P(g, 1).id, 'You chose to break Drunk.']],
  );
  assert.equal(g.log.filter((l) => l.public).length, heard);
  assert.deepEqual(secret(g).slice(-2), [
    'P1 (Red Tulip) chooses to break Drunk.',
    'P2’s Drunk is broken (Red Tulip).',
  ]);
  toNight(g);
  choose(g, 2, { target: P(g, 9).id });
  upTo(g, 'halo');
  resolve(g);
  finishNight(g);
  // Seats 8 and 10 sit beside the Dying Star: a true Halo counts both.
  assert.match(lastMessage(g, 2), /\b2\b/);
});
void test('each curse comes off whole, and its holder’s page just stops showing it', () => {
  for (const curse of ['vengeful', 'fractured', 'amnesiac'] as const) {
    const g = reaped({ 1: curse });
    const before = g.messages.length;
    picks(g, curse);
    const p = P(g, 2);
    assert.deepEqual(
      [p.curse, p.fractured, p.fracturedTonight, p.fracturedNext],
      [undefined, undefined, undefined, undefined],
      curse,
    );
    assert.equal(g.hms!.dayRoles?.[p.id], undefined);
    assert.ok(g.messages.slice(before).every((m) => m.to !== p.id));
    const own = page(g, 2);
    assert.equal(own.character?.id, 'halo', curse);
    assert.doesNotMatch(JSON.stringify(own.character), new RegExp(curse, 'i'));
  }
});
void test('with two who are Sinful the Storyteller has to say whose breaks', () => {
  const g = reaped({ 1: 'sinful', 2: 'sinful' });
  picks(g, 'sinful');
  assert.deepEqual([P(g, 2).curse, P(g, 3).curse], ['sinful', 'sinful']);
  const ask = storyteller(g, 'tulipHolder')!;
  assert.equal(ask.waiting, true);
  assert.deepEqual(
    ask.fields.find((f) => f.key === 'holder')!.options!.map((o) => o.value),
    [P(g, 2).id, P(g, 3).id],
  );
  // The night waits for it.
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  execute(g, host, { action: 'noExecution' }, later());
  assert.equal(
    storyteller(g, 'finishDay')!.reason,
    'Choose whose Sinful breaks first.',
  );
  assert.throws(
    () => execute(structuredClone(g), host, { action: 'finishDay' }, later()),
    /Choose whose Sinful breaks first/,
  );
  assert.throws(
    () =>
      execute(g, host, { action: 'tulipHolder', holder: P(g, 4).id }, later()),
    /living Villager who is Sinful/,
  );
  assert.throws(
    () =>
      execute(
        g,
        seat(g, 1),
        { action: 'tulipHolder', holder: P(g, 3).id },
        later(),
      ),
    /Only the Storyteller/,
  );
  execute(g, host, { action: 'tulipHolder', holder: P(g, 3).id }, later());
  assert.deepEqual([P(g, 2).curse, P(g, 3).curse], ['sinful', undefined]);
  assert.equal(storyteller(g, 'tulipHolder'), undefined);
  assert.equal(storyteller(g, 'finishDay')!.reason, '');
});
void test('a choice made in the night holds the dawn, not its plan', () => {
  const g = reaped({ 1: 'sinful', 2: 'sinful' });
  toNight(g);
  picks(g, 'sinful');
  while (tasks(g).some((t) => !t.done && t.key !== 'deaths')) step(g);
  const waits = 'Choose whose Sinful breaks first.';
  assert.equal(
    dawnPlan(g, { kill: [], spare: [], picks: {} }, clock)!.missing,
    waits,
  );
  while (tasks(g).some((t) => !t.done)) step(g);
  assert.equal(storyteller(g, 'dawn')!.reason, waits);
  assert.throws(
    () => execute(structuredClone(g), host, { action: 'dawn' }, later()),
    /Choose whose Sinful breaks first/,
  );
  execute(g, host, { action: 'tulipHolder', holder: P(g, 2).id }, later());
  execute(g, host, { action: 'dawn' }, later());
  assert.equal(g.phase, 'discovery');
});
void test('a Black Hole’s Sinful is a curse: broken, that Villager reads as Good while the hole lives', () => {
  const prepare = (g: Game) => {
    g.hms!.blackHoles = [
      { player: P(g, 8).id, targets: [P(g, 2).id, P(g, 9).id] },
    ];
  };
  const roles = TOWN.map((r) => (r === 'astrophage' ? 'blackhole' : r));
  const g = reaped({}, { prepare, roles });
  assert.deepEqual(listed(g), ['sinful']);
  picks(g, 'sinful');
  assert.deepEqual(g.hms!.blackHoles, [
    { player: P(g, 8).id, targets: [P(g, 9).id] },
  ]);
  toNight(g);
  // Seat 3 asks about seat 2's neighborhood through seat 2 themselves.
  assert.equal(P(g, 8).alive, true);
  assert.ok(
    !table(g)
      .players.find((p) => p.id === P(g, 2).id)!
      .statuses?.some((s) => /Sinful/.test(JSON.stringify(s))),
  );
  // A hole that is feared today still has them in its grip tomorrow.
  const feared = reaped(
    {},
    {
      roles,
      prepare: (g) => {
        prepare(g);
        P(g, 8).poisoned = true;
      },
    },
  );
  assert.deepEqual(listed(feared), ['sinful']);
  // Dead, it holds nobody.
  const gone = reaped({}, { prepare, roles, also: [8] });
  assert.equal(mine(gone), undefined);
});

// ------------------------------------------------------------- no choice, or late

void test('a choice nobody made is gone at the next dawn', () => {
  for (const g of [reaped({ 1: 'drunk' }), dreamt({ 1: 'drunk' })]) {
    if (g.phase === 'night') finishNight(g);
    toNight(g);
    assert.deepEqual(listed(g), ['drunk'], 'open through the night');
    finishNight(g);
    assert.equal(mine(g), undefined);
    assert.equal(P(g, 2).curse, 'drunk');
    assert.ok(
      secret(g).includes(
        'P1 (Red Tulip) chose no curse before dawn: nothing breaks.',
      ),
    );
    assert.throws(() => picks(g, 'drunk'), /no curse to choose/);
  }
});
void test('a night nobody plays has a dawn too', () => {
  const g = reaped({ 1: 'sinful', 2: 'sinful' });
  g.hms!.skipNight = g.night + 1;
  picks(g, 'sinful');
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  execute(g, host, { action: 'noExecution' }, later());
  assert.match(storyteller(g, 'finishDay')!.reason!, /whose Sinful breaks/);
  const open = reaped({ 1: 'drunk' });
  open.hms!.skipNight = open.night + 1;
  execute(
    open,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  execute(open, host, { action: 'finishDay' }, later());
  assert.equal(open.phase, 'discovery');
  assert.equal(mine(open), undefined);
});
void test('the Storyteller can choose for them, and a holder who has died has no curse to break', () => {
  const g = reaped({ 1: 'drunk' });
  const ask = storyteller(g, 'redTulip')!;
  assert.match(ask.title, /Break a curse for P1/);
  assert.equal(ask.waiting, undefined);
  const late = structuredClone(g);
  execute(
    g,
    host,
    { action: 'redTulip', player: P(g, 1).id, curse: 'drunk' },
    later(),
  );
  assert.equal(P(g, 2).curse, undefined);
  assert.equal(lastMessage(g, 1), 'You chose to break Drunk.');
  Object.assign(P(late, 2), { alive: false, publicAlive: false });
  picks(late, 'drunk');
  assert.equal(P(late, 2).curse, 'drunk');
  assert.equal(lastMessage(late, 1), 'You chose to break Drunk.');
  assert.match(secret(late).at(-1)!, /Nobody living carries Drunk any more/);
});
void test('one of two holders dies before the Storyteller has said whose', () => {
  const g = reaped({ 1: 'sinful', 2: 'sinful' });
  picks(g, 'sinful');
  enqueueDeath(g, P(g, 2).id, 'testing', { ready: true });
  deaths(g);
  assert.deepEqual(
    storyteller(g, 'tulipHolder')!
      .fields.find((f) => f.key === 'holder')!
      .options!.map((o) => o.value),
    [P(g, 3).id],
  );
  enqueueDeath(g, P(g, 3).id, 'testing', { ready: true });
  deaths(g);
  assert.equal(storyteller(g, 'tulipHolder'), undefined);
  toNight(g);
  finishNight(g);
  assert.ok(g.hms!.tulips!.every((t) => t.state === 'done'));
});

// ------------------------------------------------------------------- impaired

void test('a Drunk or feared Red Tulip reads the same page and breaks nothing', () => {
  for (const prepare of [
    (g: Game) => void (P(g, 1).poisoned = true),
    (g: Game) => void (P(g, 1).curse = 'drunk'),
  ]) {
    const well = reaped({ 1: 'sinful' });
    const g = reaped({ 1: 'sinful' }, { prepare, c: showing('sinful') });
    assert.deepEqual(mine(g), mine(well));
    assert.equal(lastMessage(g, 1), lastMessage(well, 1));
    picks(g, 'sinful');
    picks(well, 'sinful');
    assert.equal(lastMessage(g, 1), lastMessage(well, 1));
    assert.deepEqual([P(g, 2).curse, P(well, 2).curse], ['sinful', undefined]);
    assert.equal(
      secret(g).at(-1),
      'The Red Tulip is impaired: nothing breaks.',
    );
  }
});
void test('what an impaired Red Tulip reads is the Storyteller’s to settle, by day and at dawn', () => {
  const prepare = (g: Game) => void (P(g, 1).poisoned = true);
  assert.throws(
    () => reaped({ 1: 'drunk' }, { prepare }),
    /which curses the Red Tulip’s list shows/,
  );
  const none = reaped({ 1: 'drunk' }, { prepare, c: showing() });
  assert.match(lastMessage(none, 1), /No living Villager is cursed/);
  const lie = reaped({}, { prepare, c: showing('amnesiac', 'fractured') });
  assert.deepEqual(listed(lie), ['fractured', 'amnesiac']);

  const g = dreamt({ 1: 'vengeful' });
  P(g, 1).poisoned = true;
  while (tasks(g).some((t) => !t.done && t.key !== 'deaths')) step(g);
  const choices = { kill: [], spare: [], picks: {} };
  const open = dawnPlan(g, choices, clock)!;
  assert.equal(open.events[0].asks.length, 5);
  assert.match(open.missing!, /Red Tulip: does their list show Drunk/);
  const answered = {
    ...choices,
    picks: { [P(g, 1).id]: showing('drunk') as Record<string, string> },
  };
  assert.equal(dawnPlan(g, answered, clock)!.missing, null);
  execute(
    g,
    host,
    {
      action: 'announceDawn',
      night: g.night,
      deaths: [P(g, 1).id],
      ...answered,
    },
    later(),
  );
  assert.deepEqual(listed(g), ['drunk']);
});
void test('the fear of the Solar Eclipse itself never stops it; another fear does', () => {
  const sun = eclipsed({ 1: 'drunk' });
  assert.equal(P(sun, 1).poisoned, true);
  falls(sun);
  picks(sun, 'drunk');
  assert.equal(P(sun, 2).curse, undefined);

  // Feared by something else as well: the death waits for the Storyteller.
  const g = eclipsed({ 1: 'drunk' });
  g.hms!.fearUntilDawn!.push({ player: P(g, 1).id, night: g.night + 1 });
  // Discovery can't be over before they have settled it.
  assert.throws(
    () => execute(structuredClone(g), host, { action: 'advance' }, later()),
    /Choose “P1 dies now” first/,
  );
  falls(g);
  assert.equal(P(g, 1).alive, true);
  assert.equal(storyteller(g, 'eclipseFalls'), undefined);
  const form = storyteller(g, 'resolveDeath')!;
  assert.equal(form.fields.filter((f) => f.key.startsWith('tulip_')).length, 5);
  deaths(g, showing('drunk'));
  assert.equal(P(g, 1).alive, false);
  assert.ok(g.messages.some((m) => m.to === 'all' && m.text === 'P1 dies.'));
  picks(g, 'drunk');
  assert.equal(P(g, 2).curse, 'drunk');
});
void test('an Astrophage who ends the day leaves that death for the Storyteller', () => {
  const g = eclipsed({ 1: 'drunk' });
  g.hms!.fearUntilDawn!.push({ player: P(g, 1).id, night: g.night + 1 });
  execute(g, seat(g, 8), { action: 'astrophage', confirm: true }, later());
  assert.equal(g.phase, 'dayReview');
  assert.match(storyteller(g, 'finishDay')!.reason!, /waiting death/);
  deaths(g, showing());
  assert.equal(P(g, 1).alive, false);
  assert.equal(storyteller(g, 'finishDay')!.reason, '');
});
void test('a Fractured Red Tulip has it only while they have the role', () => {
  // Their other role last night: nothing at all.
  const other = reaped(
    { 0: 'fractured', 1: 'drunk' },
    {
      prepare: (g) => {
        g.hms!.dayRoles = { [P(g, 1).id]: 'oracle' };
      },
    },
  );
  assert.equal(mine(other), undefined);
  const own = reaped({ 0: 'fractured', 1: 'drunk' });
  assert.deepEqual(listed(own), ['drunk']);
  // The Red Tulip as somebody's second role: it seems to work.
  const g = game(
    [...TOWN.slice(1), 'priest', 'grimreaper'],
    { 0: 'fractured', 1: 'drunk' },
    'redtulip',
  );
  finishNight(g);
  g.hms!.dayRoles = { [P(g, 1).id]: 'redtulip' };
  P(g, 1).marked = true;
  execute(g, seat(g, 10), { action: 'reap', confirm: true }, later());
  deaths(g, showing('drunk'));
  picks(g, 'drunk');
  assert.equal(P(g, 2).curse, 'drunk');
});

// ----------------------------------------------------------- who learns of it

void test('only the Storyteller reads the list, the choice and whose curse broke', () => {
  const g = reaped({ 1: 'sinful', 2: 'sinful', 3: 'amnesiac' });
  const at = g.log.length;
  const pages = (g: Game) =>
    [2, 3, 5, 8, 9, 10].map((n) => {
      const { players, messages, log, controls } = page(g, n);
      return JSON.stringify({ players, messages, log, controls });
    });
  const before = pages(g);
  picks(g, 'sinful');
  execute(g, host, { action: 'tulipHolder', holder: P(g, 3).id }, later());
  assert.deepEqual(pages(g), before, 'nothing changes on anybody else’s page');
  assert.deepEqual(
    g.log.slice(at).map((l) => [!!l.public, l.text]),
    [
      [false, 'P1 (Red Tulip) chooses to break Sinful.'],
      [false, 'P3’s Sinful is broken (Red Tulip).'],
    ],
  );
  assert.ok(
    lines(g).includes(
      'P1 (Red Tulip) is shown these curses: Sinful and Amnesiac.',
    ),
  );
  for (const n of [2, 3, 4, 5, 6, 7, 8, 9, 10])
    assert.doesNotMatch(
      JSON.stringify(page(g, n)),
      /[Rr]ed ?[Tt]ulip|curses are in play|Curses in play/,
      `seat ${n}`,
    );
});
void test('undo brings back the curse and the choice, and the town hears only that', () => {
  const g = reaped({ 1: 'drunk' });
  picks(g, 'drunk');
  execute(g, host, { action: 'undo', history: g.history.at(-1)!.id }, later());
  assert.equal(P(g, 2).curse, 'drunk');
  assert.deepEqual(listed(g), ['drunk']);
  assert.equal(
    g.log.filter((l) => l.public).at(-1)!.text,
    'The Storyteller corrected an earlier decision.',
  );
  for (const n of [2, 5, 10])
    assert.doesNotMatch(JSON.stringify(page(g, n).log), /curse/i);
  picks(g, 'drunk');
  assert.equal(P(g, 2).curse, undefined);
});
