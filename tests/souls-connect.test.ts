import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BOARD_VERSION,
  type SoulsBoard,
} from '../lib/puzzles/boards/boards.ts';
import {
  gridOf,
  type Cell,
  type Grid,
  type Mask,
} from '../lib/puzzles/boards/mask.ts';
import {
  complete,
  guides,
  type Ends,
} from '../lib/puzzles/souls/completion.ts';
import { connect, noPaths } from '../lib/puzzles/souls/connect.ts';
import { rng } from '../lib/rite/random.ts';

// Whether a route is right in Lost Souls, checked against a search that shares
// nothing with the one the game uses: it walks every path there is.

/** Every way to join two ends past `used`, by walking them all. */
function everyRoute(grid: Grid, [start, end]: Ends, used: ReadonlySet<Cell>) {
  const found: Cell[][] = [];
  const walk = (route: Cell[]) => {
    for (const cell of grid.neighbors(route.at(-1)!)) {
      if (cell === end) found.push([...route, cell]);
      else if (!used.has(cell) && !route.includes(cell)) walk([...route, cell]);
    }
  };
  walk([start]);
  return found;
}
/** The fewest squares that join every pair, or none. */
function fewest(grid: Grid, pairs: Ends[], taken: Iterable<Cell>): number {
  if (!pairs.length) return 0;
  const [pair, ...rest] = pairs;
  let best = Infinity;
  const used = new Set([...taken, ...pairs.flat()]);
  if (pair.some((end) => new Set(taken).has(end))) return Infinity;
  for (const route of everyRoute(grid, pair, used))
    if (route.length < best)
      best = Math.min(
        best,
        route.length + fewest(grid, rest, [...taken, ...route]),
      );
  return best;
}
/** Small boards of any outline with a pair or more, solvable or not. */
function* smallBoards(seed: string, count: number) {
  const random = rng(seed);
  const upTo = (most: number) => Math.floor(random() * most);
  while (count) {
    const width = 2 + upTo(3);
    let grid: Grid;
    try {
      grid = gridOf(
        Array.from({ length: 2 + upTo(3) }, () =>
          Array.from({ length: width }, () =>
            random() < 0.85 ? '#' : '.',
          ).join(''),
        ),
      );
    } catch {
      continue;
    }
    const cells = [...grid.cells];
    const pick = () => cells.splice(upTo(cells.length), 1)[0];
    const pairs = 1 + upTo(3);
    if (cells.length < pairs * 2) continue;
    count--;
    yield {
      grid,
      pairs: Array.from({ length: pairs }, (): Ends => [pick(), pick()]),
    };
  }
}

const boardOf = (mask: Mask, pairs: readonly Ends[]): SoulsBoard => ({
  game: 'souls',
  version: BOARD_VERSION,
  mask,
  pairs: pairs.map(([soul, grave], i) => ({
    mark: `mark ${i}`,
    color: `color ${i}`,
    soul,
    grave,
  })),
});
const path = (text: string) => text.split(' ') as Cell[];
/** Judges paths one after another, each on the board the last one left. */
function draw(board: SoulsBoard, ...routes: string[]) {
  let paths = noPaths(board);
  return routes.map((route) => {
    const verdict = connect(board, paths, {
      revision: paths.revision,
      path: path(route),
    });
    paths = verdict.paths;
    return verdict;
  });
}

void test('completion search agrees with walking every path', () => {
  const kinds = { found: 0, none: 0, unsure: 0 };
  for (const { grid, pairs } of smallBoards('every path', 500)) {
    const found = complete(grid, pairs);
    kinds[found.kind]++;
    assert.equal(
      found.kind === 'found' ? found.squares : Infinity,
      fewest(grid, pairs, []),
      `${grid.mask.join('/')} ${JSON.stringify(pairs)}`,
    );
    if (found.kind === 'found') assert.ok(guides(grid, pairs, found.routes));
    // Which end a path starts at and what a pair is called change nothing.
    const other = complete(
      grid,
      pairs.map(([soul, grave]): Ends => [grave, soul]).reverse(),
    );
    assert.equal(other.kind, found.kind);
  }
  assert.equal(kinds.unsure, 0);
  assert.ok(kinds.found > 100 && kinds.none > 50, JSON.stringify(kinds));
});

void test('a route is accepted exactly when the others can still be led', () => {
  const kinds: Record<string, number> = {};
  for (const { grid, pairs } of smallBoards('one route', 250)) {
    if (pairs.length < 2) continue;
    const board = boardOf(grid.mask, pairs);
    const [first, ...others] = pairs;
    for (const route of everyRoute(grid, first, new Set(pairs.flat())).slice(
      0,
      12,
    )) {
      const possible = fewest(grid, others, route) < Infinity;
      for (const way of [route, route.toReversed()]) {
        const verdict = connect(board, noPaths(board), {
          revision: 0,
          path: way,
        });
        assert.equal(verdict.kind, possible ? 'accepted' : 'rejected');
        kinds[verdict.kind] = (kinds[verdict.kind] ?? 0) + 1;
      }
    }
  }
  assert.ok(
    kinds.accepted > 100 && kinds.rejected > 100,
    JSON.stringify(kinds),
  );
});

/** Two pairs that can both go straight or both go around. */
const OPEN = boardOf(
  ['###', '###', '###'],
  [
    ['0:0', '2:0'],
    ['0:2', '2:2'],
  ],
);
/** The first soul's straight way cuts the second one off. */
const CROSSING = boardOf(
  ['####', '####', '####', '####'],
  [
    ['0:1', '3:1'],
    ['1:0', '1:2'],
  ],
);

void test('either of two answers is right, drawn from either end', () => {
  for (const [first, second] of [
    ['0:0 1:0 2:0', '0:2 0:1 1:1 2:1 2:2'],
    ['0:0 0:1 1:1 2:1 2:0', '0:2 1:2 2:2'],
  ])
    for (const turned of [false, true]) {
      const way = (text: string) =>
        turned ? text.split(' ').reverse().join(' ') : text;
      const verdicts = draw(OPEN, way(first), way(second));
      assert.deepEqual(
        verdicts.map((each) => each.kind === 'accepted' && each.solved),
        [false, true],
      );
      assert.equal(verdicts[1].paths.revision, 2);
    }
});

void test('a matching route that strands another soul is wrong', () => {
  const [verdict] = draw(CROSSING, '0:1 1:1 2:1 3:1');
  assert.deepEqual(
    { ...verdict, paths: undefined },
    { kind: 'rejected', why: 'sealed', paths: undefined },
  );
  const around = '0:1 0:2 0:3 1:3 2:3 3:3 3:2 3:1';
  assert.equal(draw(CROSSING, around, '1:0 1:1 1:2').at(-1)?.kind, 'accepted');
});

void test('a wrong grave is a mistake, and so is another soul', () => {
  for (const wrong of ['0:0 0:1 0:2', '0:0 0:1 1:1 1:2 2:2'])
    assert.deepEqual(draw(OPEN, wrong)[0], {
      kind: 'rejected',
      why: 'partner',
      paths: noPaths(OPEN),
    });
});

/** Four across with a hole in the middle, and one pair besides. */
const HOLED = boardOf(
  ['####', '#.##', '####'],
  [
    ['0:0', '3:1'],
    ['0:2', '2:2'],
  ],
);
void test('a path that breaks a rule is never judged as a route', () => {
  const cases: [SoulsBoard, string, string][] = [
    [OPEN, '1:1 1:0 2:0', 'start'],
    [HOLED, '0:0 1:0 1:1 2:1 3:1', 'gap'],
    // Off one edge of the board and back on at the other.
    [HOLED, '3:1 0:2', 'gap'],
    [OPEN, '0:0 1:1 2:0', 'gap'],
    [OPEN, '0:0 1:0 0:0', 'revisit'],
    [OPEN, '0:0 1:0 1:1 0:1 0:2 1:2', 'through'],
    [OPEN, '0:0 1:0 2:0 2:1', 'through'],
    [OPEN, '', 'start'],
  ];
  for (const [board, route, why] of cases)
    assert.deepEqual(
      draw(board, route)[0],
      { kind: 'illegal', why, paths: noPaths(board) },
      route,
    );
  const [, crossed, reached] = draw(
    OPEN,
    '0:0 0:1 1:1 2:1 2:0',
    '0:2 1:2 1:1 2:1 2:2',
    // The grave belongs to a path that stands, so it is in the way as well.
    '0:2 0:1 0:0',
  );
  for (const verdict of [crossed, reached])
    assert.equal(verdict.kind === 'illegal' && verdict.why, 'crossed');
});

void test('an unfinished path is left alone and spoils nothing', () => {
  const paths = noPaths(CROSSING);
  for (const route of ['0:1', '0:1 1:1 2:1'])
    assert.deepEqual(
      connect(CROSSING, paths, { revision: 0, path: path(route) }),
      { kind: 'open', paths },
    );
  // With that line parked across the board, the other route is still right.
  assert.equal(draw(CROSSING, '1:0 1:1 1:2')[0].kind, 'accepted');
});

void test('detours and spare squares are allowed', () => {
  const [detour, last] = draw(HOLED, '0:0 1:0 2:0 3:0 3:1', '0:2 1:2 2:2');
  assert.equal(detour.kind, 'accepted');
  assert.equal(last.kind === 'accepted' && last.solved, true);
});

void test('a path takes the place of the one its pair had', () => {
  const [, replaced] = draw(OPEN, '0:0 1:0 2:0', '2:0 2:1 1:1 1:0 0:0');
  assert.equal(replaced.kind, 'accepted');
  assert.deepEqual(replaced.paths, {
    revision: 2,
    routes: [path('2:0 2:1 1:1 1:0 0:0'), null],
  });
  // A replacement that is wrong leaves the old path where it was.
  const [first, wrong] = draw(
    CROSSING,
    '0:1 0:2 0:3 1:3 2:3 3:3 3:2 3:1',
    '0:1 1:1 2:1 3:1',
  );
  assert.equal(wrong.kind, 'rejected');
  assert.equal(wrong.paths, first.paths);
});

void test('a search out of work decides nothing and can be asked again', () => {
  const paths = noPaths(CROSSING);
  for (const [route, judged] of [
    ['0:1 1:1 2:1 3:1', 'rejected'],
    ['1:0 1:1 1:2', 'accepted'],
  ]) {
    const attempt = { revision: 0, path: path(route) };
    const given = connect(CROSSING, paths, attempt, 3);
    assert.deepEqual(given, { kind: 'unsure', paths });
    assert.equal(given.paths, paths);
    assert.equal(connect(CROSSING, paths, attempt).kind, judged);
  }
});

void test('an answer about an older board changes nothing', () => {
  const [{ paths }] = draw(OPEN, '0:0 1:0 2:0');
  const late = connect(OPEN, paths, { revision: 0, path: path('0:2 1:2 2:2') });
  assert.deepEqual(late, { kind: 'stale', paths });
  assert.equal(late.paths, paths);
});
