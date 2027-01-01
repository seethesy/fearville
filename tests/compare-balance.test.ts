// The comparison of two versions of the code (scripts/compare-balance.mjs):
// that both play the same deals, and that a margin is what it says.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  compared,
  FIGURES,
  report,
  sized,
  summaryOf,
  targets,
  uneven,
} from '../scripts/balance-report.mjs';

type Game = Record<string, unknown>;
const game = (more: Game = {}): Game => ({
  deal: 'monster/',
  finished: true,
  failed: [],
  checks: 1,
  good: 0,
  evil: 1,
  jester: 0,
  hasJester: 1,
  shots: 0,
  dayOneShots: 0,
  clashes: 0,
  days: 3,
  executions: 1,
  hits: 0,
  luck: 0.125,
  goodLiving: 4,
  goodNamed: 1,
  accusations: 5,
  borrowed: 1,
  talks: 6,
  discoveries: 2,
  ...more,
});
/** `wins` games won by Good and then the rest lost. */
const won = (wins: number, of: number) =>
  Array.from({ length: of }, (_, i) =>
    game(i < wins ? { good: 1, evil: 0 } : {}),
  );

void test('two versions that are the same play the same deals to the same end', () => {
  const text = spawnSync(
    process.execPath,
    [
      '--experimental-strip-types',
      'scripts/compare-balance.mjs',
      '--before',
      '.',
      '--sizes',
      'horrors:7=2',
    ],
    { encoding: 'utf8' },
  ).stdout;
  assert.match(
    text,
    /Before: \w+(-dirty)?, bots version \d+, AI Storyteller clue/,
  );
  assert.match(text, /No game broke one and every game finished/);
  const [, every] = text.split('## Every figure');
  const figures = every.match(/^\| Standard 7 \| 2 \|.*$/gm) ?? [];
  assert.equal(figures.length, Object.keys(FIGURES).length);
  for (const line of figures) assert.match(line, /\| (same|not in play) \|$/);
});

void test('a deal that differs between the versions is a problem of the report', () => {
  const size = { script: 'horrors', players: 7 };
  const before = won(1, 2);
  assert.deepEqual(sized(size, before, before).problems, []);
  assert.match(
    sized(size, before, [before[0], game({ deal: 'ghoul/' })]).problems[0],
    /1 deals differ/,
  );
  assert.deepEqual(
    sized(size, before, [
      before[0],
      game({ finished: false, failed: ['deaths: two'] }),
    ]).problems,
    ['horrors 7, game 1: deaths: two', 'horrors 7, game 1: stuck'],
  );
});

void test('the margin is that of the difference between games on the same deal', () => {
  const { good } = FIGURES;
  // 40 of 100 become 50 of 100, and no game that was won is lost: ten games
  // differ. The spread of 0.1 is √(0.1 × 0.9 / 99), and 1.96 times that.
  const pair = compared(won(40, 100), won(50, 100), good);
  assert.equal(pair.before, 0.4);
  assert.equal(pair.after, 0.5);
  assert.ok(Math.abs(pair.margin! - 1.96 * Math.sqrt(0.09 / 99)) < 1e-9);
  assert.equal(pair.clear, true);
  // The same shares where other games are won: nothing is shared, so the
  // same difference is no longer clear.
  const apart = compared(won(40, 100), won(50, 100).toReversed(), good);
  assert.ok(Math.abs(apart.change! - 0.1) < 1e-9);
  assert.equal(apart.clear, false);
  // A share of what only some games have.
  const some = compared(
    [game(), game({ hasJester: 0 })],
    [game({ jester: 1 }), game({ hasJester: 0 })],
    FIGURES.jesterShare,
  );
  assert.deepEqual([some.before, some.after, some.of], [0, 1, [1, 1]]);
  // And one that no game has.
  assert.equal(compared([game()], [game()], FIGURES.dayOneShots).change, null);
});

void test('a target is met or missed only when its margin says so', () => {
  const at = (jesters: number, games: number) => {
    const after = Array.from({ length: games }, (_, i) =>
      game({ jester: +(i < jesters), evil: +(i >= jesters) }),
    );
    const size = sized({ script: 'horrorsPlus', players: 10 }, after, after);
    return targets([size]).find((t) => t.target.includes('Jester'))!.result;
  };
  // One player in ten, and half as much again: 15 of 100.
  assert.equal(at(40, 400), 'met');
  assert.equal(at(120, 400), 'missed');
  assert.equal(at(3, 20), 'unclear');
});

/** Six players: the Horror in seat 1, a Haunt in 2, the Jester in 3. */
const DEALT = [
  'monster',
  'basilisk',
  'jester',
  'judge',
  'pastor',
  'hunter',
].map((role, i) => ({ seat: `s${i + 1}`, role, curse: '' }));
const accuse = (seat: string, ground?: object, why = 'I feel it.') => ({
  type: 'say',
  seat,
  claim: { kind: 'accuse', target: 's1', of: 'horror', ground },
  choice: { why },
});
const names = (seat: string, room?: number) => ({
  type: 'say',
  seat,
  claim: { kind: 'role', role: 'judge' },
  ...(room && { room }),
});
const phase = (name: string, cycle: number) => ({
  type: 'phase',
  phase: name,
  cycle,
});
const counted = (events: object[]) =>
  summaryOf(
    DEALT,
    events.map((e) => ({ cycle: 1, ...e })),
    { kind: 'won', winner: 'evil' },
    { failed: [], tried: 1 },
  );

void test('an execution is set beside a pick at random among those who live', () => {
  const g = counted([
    phase('discovery', 1),
    { type: 'execution', seat: 's6' },
    { type: 'death', seat: 's5', died: true },
    // Somebody who was attacked and lived is still there to be picked.
    { type: 'death', seat: 's4', died: false },
    { type: 'execution', seat: '' },
    { type: 'execution', seat: 's1' },
  ]);
  assert.equal(g.executions, 2);
  assert.equal(g.hits, 1);
  assert.ok(Math.abs(g.luck - (1 / 6 + 1 / 4)) < 1e-9);
});

void test('what Good says of itself and by what it accuses is counted, in old logs too', () => {
  const g = counted([
    phase('discovery', 1),
    { type: 'join', seat: 's4', begins: true },
    { type: 'join', seat: 's5' },
    // Aloud, then in private, and by somebody who is not Good.
    names('s4'),
    names('s5', 1),
    names('s2'),
    accuse('s4', { kind: 'voice', of: 's5' }),
    accuse('s5', { kind: 'hunch' }, 'Somebody accuses them.'),
    // A log from before a reason was given: the Why has it.
    accuse('s6', undefined, 'I have a reason: Oskar accuses them.'),
    accuse('s6'),
    accuse('s2', { kind: 'voice', of: 's5' }),
    { type: 'death', seat: 's6', died: true },
    phase('night', 2),
    names('s5'),
    phase('discovery', 2),
  ]);
  assert.deepEqual([g.goodLiving, g.goodNamed], [2, 1]);
  assert.deepEqual([g.accusations, g.borrowed], [4, 2]);
  assert.deepEqual([g.talks, g.discoveries], [1, 2]);
  // Nothing of it in the log of a game without private talk.
  const old = counted([phase('discovery', 1)]);
  assert.deepEqual([old.talks, old.borrowed, old.luck], [0, 0, 0]);
});

void test('the town beats a random pick only when the margin says so', () => {
  const at = (hits: number, games: number, players = 8) => {
    const after = Array.from({ length: games }, (_, i) =>
      game({ hits: +(i < hits) }),
    );
    const size = sized({ script: 'horrors', players }, after, after);
    return targets([size]).find((t) => t.target.includes('random pick'))
      ?.result;
  };
  // One in eight is what a random pick hits.
  assert.equal(at(100, 400), 'met');
  assert.equal(at(20, 400), 'missed');
  assert.equal(at(52, 400), 'unclear');
  assert.equal(at(100, 400, 9), undefined);
});

void test('the report lists the sizes where Good wins too little or too much, and names both versions', () => {
  const size = (wins: number, of: number, players: number) =>
    sized({ script: 'horrors', players }, won(wins, of), won(wins, of));
  const sizes = [size(160, 400, 7), size(200, 400, 8), size(23, 40, 9)];
  assert.deepEqual(
    (uneven(sizes) as { players: number; sure: boolean }[]).map((o) => [
      o.players,
      o.sure,
    ]),
    [
      [7, true],
      [9, false],
    ],
  );
  const text = report(sizes, { before: 'abc, bots 2', after: 'def, bots 3' });
  assert.match(text, /Before: abc, bots 2\.\n\nAfter: def, bots 3\./);
  assert.match(
    text,
    /\| Standard 7 \| 400 \| 40\.0% \| 40\.0% ± 4\.8% \| yes \|/,
  );
  assert.match(text, /\| Standard 8 \| The town’s execution beats/);
});
