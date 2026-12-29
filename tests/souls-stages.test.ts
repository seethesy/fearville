import assert from 'node:assert/strict';
import test from 'node:test';
import { readBoard } from '../lib/puzzles/boards/boards.ts';
import { levelOf } from '../lib/puzzles/boards/dealing.ts';
import { outlineName } from '../lib/puzzles/boards/silhouettes.ts';
import { likeness } from '../lib/puzzles/boards/variety.ts';
import type { Cell } from '../lib/puzzles/boards/mask.ts';
import { guides } from '../lib/puzzles/souls/completion.ts';
import { connect, noPaths } from '../lib/puzzles/souls/connect.ts';
import { dealSouls, SOULS_LEVELS } from '../lib/puzzles/souls/deal.ts';
import { endsOf, soulsEffort } from '../lib/puzzles/souls/effort.ts';
import { SOULS_STAGES, type SoulsStage } from '../lib/puzzles/souls/stages.ts';

/** Every stage as a player sees it: a letter for a soul, its capital a grave. */
const PICTURES: Record<string, string> = {
  'campaign-souls-1': 'a...A b...B',
  'campaign-souls-2': 'a.. .B. b.A',
  'campaign-souls-3': '..b..a .A..B. ......',
  'campaign-souls-4': 'a.B ... ... ... .b. ..A',
  'campaign-souls-5': '__.a. _.c.A ....b .C.._ B..__',
  'campaign-souls-6': 'a.... .___. ....A .b..B',
  'campaign-souls-7': '..A_.b .a...C ..B_c.',
  'campaign-souls-8': 'a.A.. ..... .c.b. B...C',
  'campaign-souls-9': 'B...A .ab.. .....',
  'campaign-souls-10': '_.c._ a.b.. .._B. A...C _..._',
};
function picture({ board }: SoulsStage) {
  const at = new Map<string, string>();
  board.pairs.forEach(({ soul, grave }, i) => {
    at.set(soul, 'abc'[i]);
    at.set(grave, 'ABC'[i]);
  });
  return board.mask
    .map((row, y) =>
      row
        .split('')
        .map((square, x) =>
          square === '.' ? '_' : (at.get(`${x}:${y}`) ?? '.'),
        )
        .join(''),
    )
    .join(' ');
}
/** Plays paths in order; whether each was right and the last one solved it. */
function plays({ board }: SoulsStage, routes: readonly Cell[][]) {
  let paths = noPaths(board);
  let solved = false;
  for (const path of routes) {
    const verdict = connect(board, paths, { revision: paths.revision, path });
    if (verdict.kind !== 'accepted') return false;
    ({ paths, solved } = verdict);
  }
  return solved;
}

void test('the ten stages stand as they were drawn', () => {
  assert.deepEqual(
    Object.fromEntries(SOULS_STAGES.map((each) => [each.id, picture(each)])),
    PICTURES,
  );
});

void test('no stage is above the first level and its answer plays', () => {
  for (const stage of SOULS_STAGES) {
    const { board, grid } = readBoard(JSON.parse(JSON.stringify(stage.board)));
    assert.equal(board.game, 'souls');
    assert.ok(guides(grid, endsOf(stage.board), stage.answer), stage.id);
    const effort = soulsEffort(stage.board)!.effort;
    assert.equal(levelOf(effort, SOULS_LEVELS), 1, `${stage.id}: ${effort}`);
    assert.ok(plays(stage, stage.answer), stage.id);
    const back = stage.answer.toReversed().map((path) => path.toReversed());
    assert.ok(plays(stage, back), `${stage.id} from its graves`);
  }
});

void test('no two stages are one board turned, mirrored or renamed', () => {
  const boards = SOULS_STAGES.map(({ board }) => board);
  assert.equal(new Set(boards.map((board) => likeness(board).text)).size, 10);
  const outlines = new Set<string>(boards.map(({ mask }) => outlineName(mask)));
  for (const kind of ['rectangle', 'stepped or notched', 'with a hole'])
    assert.ok(outlines.has(kind), kind);
});

void test('the island may be passed on either side', () => {
  const island = SOULS_STAGES[5];
  const other = '0:0 0:1 0:2 1:2 2:2 3:2 4:2'.split(' ') as Cell[];
  assert.ok(plays(island, [other, island.answer[1]]));
  assert.notDeepEqual(other, island.answer[0]);
});

void test('dealing a board leaves the stages alone', () => {
  const before = JSON.stringify(SOULS_STAGES);
  for (const { id } of SOULS_STAGES) dealSouls(id, 1);
  assert.equal(JSON.stringify(SOULS_STAGES), before);
});
