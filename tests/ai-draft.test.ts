// The setup page of AI games: what it shows is what is started, and which
// choices still stand when the version or the number of players changes. And
// what the page of a run shows of a game that is still being played.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  counted,
  draftIssue,
  newDraft,
  redraft,
  runOf,
  seatRoles,
  withStyle,
  withWeight,
  type Draft,
} from '../lib/ai-games/draft.ts';
import { entriesOf } from '../lib/ai-games/entries.ts';
import type { RunView } from '../lib/ai-games/keeper.ts';
import type { GameRow } from '../lib/ai-games/library.ts';
import { seatsOf } from '../lib/ai-games/log.ts';
import { presetsOf } from '../lib/ai-games/role-sets.ts';
import type { CpuChoice } from '../lib/ai-games/mix.ts';
import { readRun, type SeatChoice } from '../lib/ai-games/settings.ts';
import {
  filtered,
  FILTERS,
  joined,
  phaseText,
  relisted,
} from '../lib/ai-games/watch.ts';
import { STYLES, type StyleId } from '../lib/game/storyteller/styles.ts';
import { aiSettings, play } from './ai-table.ts';

const EIGHT = [
  'doctor',
  'detective',
  'mortician',
  'teacher',
  'vigilante',
  'executioner',
  'basilisk',
  'monster',
];
const picked = (roles = EIGHT, curses = ['fractured']) =>
  redraft(newDraft(), { from: 'picked', picked: { roles, curses } });
/** What the server makes of what the page sends. */
const started = (d: Draft) => readRun(JSON.parse(JSON.stringify(runOf(d))));

void test('a new draft can be started as it is', () => {
  assert.equal(draftIssue(newDraft()), '');
  assert.deepEqual(started(newDraft()), runOf(newDraft()));
});

void test('every choice reaches the server as it is shown', () => {
  const d = redraft(picked(), { games: 25, speed: 2 });
  d.seats = d.seats.with(2, {
    ...d.seats[2],
    role: 'monster',
    cpu: { archetype: 'Chaotic', skill: 'Expert', hunches: 65, randomness: 0 },
  });
  const run = started(d);
  assert.deepEqual(run, runOf(d));
  assert.equal(run.games, 25);
  assert.equal(run.speed, 2);
  assert.equal(run.seats.length, 8);
  assert.deepEqual(run.roles, {
    from: 'picked',
    roles: EIGHT,
    curses: ['fractured'],
  });
  assert.deepEqual(run.seats[2].cpu, d.seats[2].cpu);
  assert.equal(run.seats[2].role, 'monster');

  const [preset] = presetsOf('horrors', 8);
  const listed = redraft(d, { from: 'preset', preset: preset.id });
  assert.deepEqual(started(listed).roles, {
    from: 'preset',
    preset: preset.id,
  });
});

void test('a style moves the sliders, and a slider makes the style custom', () => {
  for (const id of Object.keys(STYLES) as StyleId[]) {
    const d = withStyle(newDraft(), id);
    assert.deepEqual(started(d).storyteller, {
      style: id,
      weights: STYLES[id].weights,
    });
    if (STYLES[id].weights) assert.deepEqual(counted(d), STYLES[id].weights);
  }
  // 30, 30, 15, 15 and 60 are 150: the page shows each one's share of them.
  const own = withWeight(newDraft(), 'variety', 60);
  assert.equal(own.style, 'custom');
  assert.deepEqual(counted(own), {
    connection: 20,
    deduction: 20,
    pacing: 10,
    opportunity: 10,
    variety: 40,
  });
  assert.deepEqual(started(own).storyteller, {
    style: 'custom',
    weights: counted(own),
  });
  const none = withStyle(withStyle(newDraft(), 'neutral'), 'custom');
  assert.match(draftIssue(none), /weight/);
  assert.equal(draftIssue(withWeight(none, 'pacing', 5)), '');
});

void test('starting waits until every team has the roles it needs', () => {
  assert.equal(draftIssue(picked()), '');
  assert.equal(
    draftIssue(picked(EIGHT.slice(1))),
    'Villagers: 4 picked, 5 needed.',
  );
  assert.equal(draftIssue(picked(EIGHT, [])), 'Curses: 0 picked, 1 needed.');
  assert.match(
    draftIssue(redraft(newDraft(), { from: 'preset' })),
    /Choose a preset/,
  );
});

void test('another version or number of players drops only what is no longer legal', () => {
  const plus = redraft(newDraft(), {
    script: 'horrorsPlus',
    players: 12,
    from: 'picked',
    picked: { roles: ['doctor', 'mayor', 'monster'], curses: ['sinful'] },
  });
  plus.seats = plus.seats
    .with(0, { ...plus.seats[0], role: 'mayor' })
    .with(1, { ...plus.seats[1], role: 'doctor' })
    .with(11, { ...plus.seats[11], role: 'monster' });
  const own = withWeight(plus, 'pacing', 45);
  const standard = redraft(own, { script: 'horrors' });
  // Standard seats ten at most and has no Mayor.
  assert.equal(standard.players, 10);
  assert.deepEqual(standard.picked, {
    roles: ['doctor', 'monster'],
    curses: ['sinful'],
  });
  assert.deepEqual(standard.seats.map((s) => s.role).filter(Boolean), [
    'doctor',
  ]);
  assert.equal(standard.seats[1].role, 'doctor');
  // Everything else is as it was.
  assert.deepEqual(standard.weights, own.weights);
  assert.equal(standard.style, 'custom');
  assert.deepEqual(
    standard.seats.map((s) => s.cpu),
    own.seats.map((s) => s.cpu),
  );
  assert.deepEqual(standard.mix, own.mix);
  assert.equal(standard.games, own.games);

  // While they are still being picked, more of a team than a smaller table
  // needs are for the admin to take back, and the count says so.
  const five = redraft(picked(EIGHT.slice(0, 7)), { players: 5 });
  assert.deepEqual(five.picked.roles, EIGHT.slice(0, 7));
  assert.match(draftIssue(five), /^Villagers: 5 picked, \d needed\.$/);

  // A preset is for one number of players.
  const [preset] = presetsOf('horrors', 8);
  const listed = redraft(newDraft(), { from: 'preset', preset: preset.id });
  assert.equal(redraft(listed, { games: 3 }).preset, preset.id);
  assert.equal(redraft(listed, { players: 9 }).preset, '');
});

void test('a seat holds a role that is in play, and no two seats the same', () => {
  const d = picked();
  const held = redraft(d, {
    seats: d.seats
      .with(0, { ...d.seats[0], role: 'doctor' })
      .with(3, { ...d.seats[3], role: 'monster' })
      .with(4, { ...d.seats[4], role: 'doctor' }),
  });
  assert.equal(held.seats[4].role, '');
  assert.equal(draftIssue(held), '');
  const without = redraft(held, {
    picked: { ...held.picked, roles: EIGHT.filter((id) => id !== 'doctor') },
  });
  assert.equal(without.seats[0].role, '');
  assert.equal(without.seats[3].role, 'monster');
  assert.ok(!seatRoles(without).includes('doctor'));
});

void test('a new player starts with nothing chosen, and the others keep what they have', () => {
  const way = (d: Draft, i: number) => {
    const { archetype, skill } = d.seats[i].cpu;
    return [archetype, skill];
  };
  const set = (d: Draft, i: number, cpu: Partial<CpuChoice>) =>
    redraft(d, {
      seats: d.seats.with(i, {
        ...d.seats[i],
        cpu: { ...d.seats[i].cpu, ...cpu },
      }),
    });
  const eight = set(
    set(newDraft(), 1, { archetype: 'Leader', skill: 'Expert' }),
    7,
    { archetype: 'Quiet', randomness: 60 },
  );
  assert.deepEqual(way(eight, 0), ['', '']);
  const nine = redraft(eight, { players: 9 });
  assert.deepEqual(way(nine, 1), ['Leader', 'Expert']);
  assert.deepEqual(way(nine, 7), ['Quiet', '']);
  assert.deepEqual(way(nine, 8), ['', '']);
  // Somebody who left does not come back as they were.
  const back = redraft(redraft(nine, { players: 7 }), { players: 8 });
  assert.deepEqual(way(back, 1), ['Leader', 'Expert']);
  assert.deepEqual(way(back, 7), ['', '']);
});

void test('a table mix that no longer fits is kept, and the page asks for a change', () => {
  const d = redraft(newDraft(), {
    script: 'horrorsPlus',
    players: 12,
    mix: { archetype: { Leader: 3, Follower: 4 }, skill: { Expert: 'in' } },
  });
  assert.equal(draftIssue(d), '');
  assert.deepEqual(started(d).mix, d.mix);
  const six = redraft(d, { script: 'horrors', players: 6 });
  assert.deepEqual(six.mix, d.mix);
  assert.match(draftIssue(six), /Lower Leader or Follower\.$/);
  assert.throws(() => started(six), /Lower Leader or Follower/);
});

void test('the players and the games stay within what a run can have', () => {
  const d = redraft(newDraft(), { players: 99, games: 1000 });
  assert.equal(d.players, 10);
  assert.equal(d.games, 100);
  assert.equal(redraft(d, { players: 1, games: 0 }).players, 5);
  assert.equal(redraft(d, { games: 0 }).games, 1);
});

void test('a running game grows by what is new, and the next one starts afresh', () => {
  const { match, events } = play(aiSettings('horrors', 5, 'watched'));
  const at = (id: number, from: number, to: number): RunView['game'] => ({
    id,
    phase: 'night',
    cycle: 1,
    at: 0,
    seats: seatsOf(match).map((s) => ({ ...s, alive: true })),
    events: events.slice(from, to),
  });
  const first = joined(null, at(7, 0, 10));
  const same = joined(first, at(7, 0, 0));
  assert.equal(same!.events, first!.events);
  assert.deepEqual(joined(first, at(7, 10, 25))!.events, events.slice(0, 25));
  assert.equal(joined(first, null), first);
  assert.deepEqual(joined(first, at(8, 0, 3))!.events, events.slice(0, 3));
});

void test('the log can be narrowed to one kind, under the nights and days that have it', () => {
  const { match, events } = play(
    aiSettings('horrors', 7, 'narrowed', { cpu: { archetype: 'Breaker' } }),
  );
  const entries = entriesOf(seatsOf(match), events);
  assert.deepEqual(filtered(entries, 'all'), entries);
  for (const { id } of FILTERS.slice(1)) {
    const shown = filtered(entries, id);
    assert.deepEqual(
      shown.filter((e) => !e.heading),
      entries.filter((e) => e.kind === id),
    );
    // No heading stands over nothing.
    shown.forEach((e, i) => {
      if (e.heading) assert.equal(shown[i + 1]?.kind, id);
    });
    assert.ok(shown.length > 1, id);
  }
  assert.equal(phaseText('night', 2), 'Night 2');
  assert.equal(phaseText('nomination', 1), 'Day 1 · Nominations');
  assert.equal(phaseText('ended', 3), 'Over');
});

void test('looking again keeps the older games that were opened', () => {
  const games = (...ids: number[]) => ids.map((id) => ({ id }) as GameRow);
  const old = { query: '', games: games(9, 8, 7, 6, 5, 4), more: true };
  const now = { query: '', games: games(10, 9, 8), more: true };
  assert.deepEqual(relisted(old, now), {
    query: '',
    games: games(10, 9, 8, 7, 6, 5, 4),
    more: true,
  });
  assert.equal(relisted(old, { ...now, query: 'winner=good' }).games.length, 3);
  assert.deepEqual(relisted(null, now), now);
  const few = { query: '', games: games(10), more: false };
  assert.deepEqual(relisted(old, few), few);
});

void test('hunches start at 20, and a set from before them is still played by its Randomness', () => {
  assert.ok(newDraft().seats.every((s) => s.cpu.hunches === 20));
  const { seats, ...run } = JSON.parse(JSON.stringify(runOf(newDraft())));
  const old = readRun({
    ...run,
    seats: seats.map((s: SeatChoice) => ({
      ...s,
      cpu: { archetype: s.cpu.archetype, skill: s.cpu.skill, randomness: 35 },
    })),
  });
  for (const { cpu } of old.seats) {
    assert.equal(cpu.randomness, 35);
    assert.equal(cpu.hunches, undefined);
  }
  for (const hunches of [-1, 101, 2.5, 'many'])
    assert.throws(
      () =>
        readRun({
          ...run,
          seats: seats.map((s: SeatChoice) => ({
            ...s,
            cpu: { ...s.cpu, hunches },
          })),
        }),
      /Hunches is a whole number from 0 to 100/,
    );
});
