// Whom the AI Storyteller lets come to harm where the rules leave it open: the
// neighbor a Monster frightens, the Haunt a Hunter takes along and the role a
// Fractured player has next.
import test from 'node:test';
import assert from 'node:assert/strict';
import { propose, type Draws } from '../lib/game/storyteller/director.ts';
import { FAVOR_SETTINGS, tableOf } from '../lib/game/storyteller/evil.ts';
import {
  fearChoice,
  fracturedChoice,
  hauntChoice,
} from '../lib/game/storyteller/harm.ts';
import {
  NEUTRAL_POLICY,
  neutralPick,
  POLICIES,
  POLICY_VERSION,
} from '../lib/game/storyteller/score.ts';
import { seatId } from '../lib/game/storyteller/fixture.ts';
import { beginNight } from '../lib/game/engine.ts';
import { giveNextRole } from '../lib/game/rules/curses.ts';
import { hms } from '../lib/game/hms.ts';
import { newPlayer, type Game } from '../lib/game/types.ts';
import { FakeTable } from './director-table.ts';

/** A Plus table on its second night with these roles by seat. */
function night(roles: string[]) {
  const { game: g, record } = FakeTable.automatic();
  g.script = 'horrorsPlus';
  g.automatic!.plus = true;
  g.players = roles.map((role, i) => ({
    ...newPlayer('Seat ' + (i + 1), i + 1),
    id: seatId(i + 1),
    role,
    shown: role,
  }));
  g.messages = [];
  g.day = g.night = 1;
  beginNight(g, 1000);
  return { g, d: record };
}
const at = (g: Game, ...seats: number[]) => seats.map((n) => g.players[n - 1]);
const feared = (g: Game, ...near: number[]) =>
  fearChoice(tableOf(g), at(g, ...near), FAVOR_SETTINGS).from;
const kill = (g: Game, n: number) =>
  Object.assign(g.players[n - 1], { alive: false, publicAlive: false });

const TABLE = [
  'detective',
  'doctor',
  'carpenter',
  'judge',
  'hunter',
  'magistrate',
  'jester',
  'succubus',
  'banshee',
  'monster',
];

void test('a Monster frightens a Good neighbor before an Evil one', () => {
  const { g } = night(TABLE);
  assert.deepEqual(feared(g, 3, 8), [seatId(3)]);
  assert.deepEqual(feared(g, 3, 10), [seatId(3)]);
  assert.deepEqual(feared(g, 3, 7), [seatId(3)]);
});

void test('the Monster itself is frightened only when nobody else can be', () => {
  const { g } = night(TABLE);
  assert.deepEqual(feared(g, 7, 10), [seatId(7)]);
  assert.deepEqual(feared(g, 9, 10), [seatId(9)]);
  assert.deepEqual(feared(g, 10), [seatId(10)]);
});

void test('of two Good neighbors it is the one who would do more, unless Evil is far ahead', () => {
  const { g } = night(TABLE);
  assert.deepEqual(feared(g, 1, 3), [seatId(1)]);
  assert.deepEqual(feared(g, 2, 3), [seatId(2)]);
  // A Drunk Detective's ability fails already.
  g.players[0].curse = 'drunk';
  assert.deepEqual(feared(g, 1, 4), [seatId(4)]);
  delete g.players[0].curse;
  // What was feared tonight works again tomorrow.
  g.players[0].feared = true;
  assert.deepEqual(feared(g, 1, 4), [seatId(1)]);
  for (const n of [2, 4, 5]) kill(g, n);
  assert.deepEqual(feared(g, 1, 3).sort(), [seatId(1), seatId(3)]);
  assert.deepEqual(feared(g, 3, 10), [seatId(3)]);
});

void test('a Hunter takes along the Haunt Evil misses least', () => {
  const { g } = night(TABLE);
  const { from, weighed } = hauntChoice(tableOf(g), FAVOR_SETTINGS);
  assert.deepEqual(from, [seatId(9)]);
  assert.equal(weighed.length, 2);
  assert.ok(weighed.every((o) => o.notes[0].text));
});

void test('a Fractured player has the role that misleads them, and not every night', () => {
  const { g } = night(TABLE);
  const p = g.players[1];
  p.curse = 'fractured';
  p.fractured = 'tracker';
  const next = () => fracturedChoice(tableOf(g), p, FAVOR_SETTINGS);
  const had: string[] = [];
  for (let n = 0; n < 6; n++) {
    const { from, weighed } = next();
    assert.equal(from.length, 1);
    assert.equal(weighed.length, 2);
    had.push(from[0]);
    p.fracturedNext = from[0];
    giveNextRole(g, p, 2000 + n);
  }
  assert.equal(had[0], 'tracker');
  assert.ok(had.includes('doctor'), had.join());
  // When Evil is far ahead they have the role that is truly theirs.
  for (const n of [1, 3, 4, 5, 6]) kill(g, n);
  assert.deepEqual([next().eased, next().from], [true, ['doctor']]);
});

/** The step for seat 3's death by the Monster, seats 2 and 4 beside it. */
function death(g: Game, d: Parameters<typeof propose>[1], policy: string) {
  g.director = { policy, round: d.round };
  g.nightChoiceTasks = [];
  hms(g).deathQueue.push({
    id: 'k',
    player: seatId(5),
    cause: 'Monster',
    by: 'monster',
    night: true,
    ready: true,
  } as never);
  const draws: Draws = [];
  const p = propose(
    g,
    { ...d, policy, tuning: POLICIES[policy] },
    1,
    g.nightChoiceDeadline! + 1,
    draws,
  );
  assert.ok(p && 'step' in p && p.step.kind === 'death', JSON.stringify(p));
  return { fields: p.step.fields, draws, at: p.key.split('/death/')[0] };
}

void test('the step takes both picks, with what else there was; Neutral draws evenly', () => {
  const now = night(TABLE);
  const { fields, draws } = death(now.g, now.d, POLICY_VERSION);
  assert.deepEqual(fields, {
    monsterFear: seatId(4),
    hunterHaunt: seatId(9),
  });
  assert.deepEqual(
    draws.map((x) => x.weighed!.map((o) => o.id)),
    [
      [seatId(4), seatId(6)],
      [seatId(9), seatId(8)],
    ],
  );
  const even = night(TABLE);
  const drawn = death(even.g, even.d, NEUTRAL_POLICY);
  // Living neighbors in the engine's order, and the living Haunts by seat.
  const near = drawn.draws[0].from;
  assert.deepEqual([...near].sort(), [seatId(4), seatId(6)]);
  assert.deepEqual(drawn.fields, {
    monsterFear: neutralPick(near, even.d.seed, drawn.at + '/fear'),
    hunterHaunt: neutralPick(
      [seatId(8), seatId(9)],
      even.d.seed,
      drawn.at + '/hunter',
    ),
  });
  assert.ok(drawn.draws.every((x) => !x.weighed));
});
