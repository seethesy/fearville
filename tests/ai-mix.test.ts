// Who sits at the table of each AI game: what was left open is drawn from the
// game's own seed, and the table mix says how many of each kind there are.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ARCHETYPES, SKILLS } from '../lib/game/cpu/types.ts';
import { styleOf } from '../lib/game/storyteller/styles.ts';
import {
  drawCpus,
  mixIssue,
  NO_MIX,
  planOf,
  readMix,
  type CpuChoice,
  type Mix,
} from '../lib/ai-games/mix.ts';
import {
  defaultSeat,
  gameOf,
  readRun,
  type RunSettings,
} from '../lib/ai-games/settings.ts';
import { settledSeat } from './ai-table.ts';

const table = (players: number, by: Record<number, Partial<CpuChoice>> = {}) =>
  Array.from({ length: players }, (_, i): CpuChoice => ({
    ...defaultSeat(i).cpu,
    ...by[i + 1],
  }));
const games = (seats: CpuChoice[], mix: Partial<Mix> | undefined, n = 20) =>
  Array.from({ length: n }, (_, i) =>
    drawCpus(seats, mix && { ...NO_MIX, ...mix }, `game-${i}`),
  );
const counted = (kinds: readonly string[]) => {
  const counts: Record<string, number> = {};
  for (const k of kinds) counts[k] = (counts[k] ?? 0) + 1;
  return counts;
};
const archetypes = (cpus: { archetype: string }[]) =>
  cpus.map((c) => c.archetype);
const skills = (cpus: { skill: string }[]) => cpus.map((c) => c.skill);

void test('players left open differ from game to game, each kind about as often', () => {
  const all = games(table(8), undefined, 50);
  assert.equal(new Set(all.map((g) => JSON.stringify(g))).size, 50);
  const often = counted(all.flatMap(archetypes));
  // Six archetypes in 400 seats: 67 each. The one that breaks rules is not one.
  assert.deepEqual(
    Object.keys(often).toSorted((a, b) => a.localeCompare(b)),
    ARCHETYPES.filter((a) => a !== 'Breaker').toSorted((a, b) =>
      a.localeCompare(b),
    ),
  );
  for (const n of Object.values(often)) assert.ok(n > 45 && n < 90, `${n}`);
  const able = counted(all.flatMap(skills));
  assert.equal(Object.keys(able).length, SKILLS.length);
  for (const n of Object.values(able)) assert.ok(n > 75 && n < 125, `${n}`);
  // No seat has a kind of its own.
  for (let seat = 0; seat < 8; seat++)
    assert.ok(new Set(all.map((g) => g[seat].archetype)).size >= 5);
});

void test('the same seed draws the same players, and a choice stands in every game', () => {
  const seats = table(8, {
    3: { archetype: 'Leader', skill: 'Expert', hunches: 5 },
    4: { archetype: 'Breaker' },
  });
  assert.deepEqual(games(seats, undefined), games(seats, undefined));
  for (const g of games(seats, undefined)) {
    assert.deepEqual(g[2], {
      archetype: 'Leader',
      skill: 'Expert',
      hunches: 5,
      randomness: 0,
    });
    assert.equal(g[3].archetype, 'Breaker');
    assert.equal(archetypes(g).filter((a) => a === 'Breaker').length, 1);
    for (const c of g) {
      assert.ok(ARCHETYPES.includes(c.archetype));
      assert.ok(SKILLS.includes(c.skill));
    }
  }
});

void test('a table mix gives exactly the numbers asked for in every game', () => {
  for (const g of games(table(10), { skill: { Skilled: 'in', Expert: 'in' } }))
    assert.ok(skills(g).every((s) => s === 'Skilled' || s === 'Expert'));

  for (const g of games(table(10), {
    skill: { Casual: 'in', Skilled: 'in', Expert: 2 },
  })) {
    const { Expert, Casual = 0, Skilled = 0, New } = counted(skills(g));
    assert.equal(Expert, 2);
    assert.equal(Casual + Skilled, 8);
    assert.equal(New, undefined);
  }

  const seats = new Set<number>();
  for (const g of games(table(10), { archetype: { Leader: 3, Follower: 4 } })) {
    const { Leader, Follower, Breaker } = counted(archetypes(g));
    assert.equal(Leader, 3);
    // The rest are anything else, not more of what has a number.
    assert.equal(Follower, 4);
    assert.equal(Breaker, undefined);
    g.forEach((c, i) => c.archetype === 'Leader' && seats.add(i));
  }
  // A kind has no seat of its own, and with it no role of its own.
  assert.equal(seats.size, 10);

  // The one that breaks rules comes when it is asked for.
  for (const g of games(table(6), { archetype: { Breaker: 1 } }))
    assert.equal(counted(archetypes(g)).Breaker, 1);
});

void test('a player set by hand counts as one of those asked for', () => {
  const seats = table(10, { 6: { archetype: 'Leader' } });
  const mix = { ...NO_MIX, archetype: { Leader: 3, Quiet: 'in' as const } };
  assert.deepEqual(planOf('archetype', seats, mix), {
    owed: [['Leader', 2]],
    pool: ['Quiet'],
    left: 7,
    issue: '',
  });
  for (const g of games(seats, mix)) {
    assert.equal(g[5].archetype, 'Leader');
    assert.deepEqual(counted(archetypes(g)), { Leader: 3, Quiet: 7 });
  }
});

void test('a mix that cannot be seated says what to change', () => {
  const mix: Mix = {
    archetype: { Leader: 3, Follower: 4 },
    skill: { Expert: 2 },
  };
  assert.equal(mixIssue(table(12), mix), '');
  assert.equal(mixIssue(table(7), mix), '');
  assert.equal(
    mixIssue(table(6), mix),
    'Table mix: 7 asked for by archetype, and room for 6. Lower Leader or Follower.',
  );
  // Players set to another kind take a seat each.
  assert.equal(
    mixIssue(table(7, { 1: { archetype: 'Quiet' } }), mix),
    'Table mix: 7 asked for by archetype, and room for 6. Lower Leader or Follower.',
  );
  const three = { 1: 'Expert', 2: 'Expert', 3: 'Expert' } as const;
  assert.equal(
    mixIssue(
      table(
        8,
        Object.fromEntries(
          Object.entries(three).map(([i, skill]) => [i, { skill }]),
        ),
      ),
      mix,
    ),
    'Table mix: 3 players set to Expert, and the mix has 2.',
  );
  assert.equal(
    mixIssue(table(8), {
      ...NO_MIX,
      skill: { New: 1, Casual: 1, Skilled: 1, Expert: 1 },
    }),
    'Table mix: 4 seats without a skill. Raise a number or put one in the mix.',
  );
});

void test('the server takes the mix the page sends and refuses any other', () => {
  const asked = (mix: unknown, players = 6): RunSettings =>
    readRun({
      script: 'horrors',
      seats: Array.from({ length: players }, (_, i) => defaultSeat(i)),
      mix,
      roles: { from: 'random' },
      storyteller: styleOf('balanced'),
      speed: 8,
      games: 3,
    });
  const mix = { archetype: { Leader: 2 }, skill: { Expert: 'in' } };
  assert.deepEqual(asked(mix).mix, mix);
  // Nothing mixed is not written down.
  assert.ok(!('mix' in asked(undefined)));
  assert.ok(!('mix' in asked(NO_MIX)));
  assert.throws(() => asked({ archetype: { Leader: 7 } }), /table mix/);
  assert.throws(() => asked({ archetype: { Leader: 4, Quiet: 3 } }), /room/);
  for (const wrong of [
    { archetype: { Random: 1 } },
    { archetype: { Expert: 1 } },
    { skill: { Expert: 0 } },
    { skill: { Expert: 1.5 } },
    { skill: { Expert: 'out' } },
  ])
    assert.equal(readMix(wrong, 6), null, JSON.stringify(wrong));
});

void test('a set from before players could be left open plays the players it has', () => {
  const run: RunSettings = {
    script: 'horrors',
    seats: Array.from({ length: 6 }, (_, i) => settledSeat(i)),
    roles: { from: 'random' },
    storyteller: styleOf('balanced'),
    speed: 8,
    games: 50,
  };
  for (const seed of ['one', 'two'])
    assert.deepEqual(gameOf(run, seed), {
      seed,
      script: run.script,
      seats: run.seats,
      roles: run.roles,
      storyteller: run.storyteller,
    });
});
