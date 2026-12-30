// The comparison of two versions of the code (scripts/compare-balance.mjs):
// that both play the same deals, and that a margin is what it says.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  compared,
  FIGURES,
  sized,
  targets,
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
  assert.match(text, /No game broke one and every game finished/);
  const figures = text.match(/^\| Standard 7 \| 2 \|.*$/gm) ?? [];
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
