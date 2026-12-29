import assert from 'node:assert/strict';
import test from 'node:test';
import { readBoard, shapeText } from '../lib/puzzles/boards/boards.ts';
import { levelOf } from '../lib/puzzles/boards/dealing.ts';
import { cellAt, type Cell } from '../lib/puzzles/boards/mask.ts';
import { outlineName } from '../lib/puzzles/boards/silhouettes.ts';
import { likeness } from '../lib/puzzles/boards/variety.ts';
import { dealSeal, SEAL_LEVELS } from '../lib/puzzles/seal/deal.ts';
import { sealEffort } from '../lib/puzzles/seal/effort.ts';
import {
  contradiction,
  isSealed,
  maskOf,
  rulesOf,
  sealOf,
} from '../lib/puzzles/seal/rules.ts';
import { divisions } from '../lib/puzzles/seal/solver.ts';
import { SEAL_STAGES } from '../lib/puzzles/seal/stages.ts';
import { wardsFor, wardState } from '../lib/puzzles/seal/ward.ts';
import { holds } from './seal-oracle.ts';

/**
 * Every stage as it stands for good: its rules, its outline, what is on the
 * stones, and beside each a division that looks right and is not.
 */
const STAGES: Record<string, [string, string]> = {
  'campaign-seal-1': [
    'Town sigils | ## ## ## ## | moon=0:1,1:1,0:2,1:3 star=0:0,1:0,1:2,0:3',
    'aa bb cd cd',
  ],
  'campaign-seal-2': [
    'Town sigils | #### #### #### | moon=0:0,2:1,0:2,2:2 star=2:0,0:1,1:2,3:2 sun=1:0,3:0,1:1,3:1',
    'aaab cccb dddb',
  ],
  'campaign-seal-3': [
    'Ritual set | ### ### ##. | set=###/#..,##/##',
    'aaa bbb bb_',
  ],
  'campaign-seal-4': [
    'Ritual set | ..## .### ###. ##.. | set=###/##.,###/##.',
    '__aa _aab bab_ bb__',
  ],
  'campaign-seal-5': [
    'Town sigils, Shape bank | .### #### ###. | moon=1:0,1:1,1:2 bank=###,##/##,####',
    '_aaa bbbc ccc_',
  ],
  'campaign-seal-6': [
    'Town sigils, Binding size | ### ### ### ### | moon=1:0,2:0,0:3 star=0:1,0:2,2:2 size=4',
    'aaa abb cbb ccc',
  ],
  'campaign-seal-7': [
    'Echo wards, Binding size | .### ##.# #### ##.. | echo size=4',
    '_aab aa_b cbbb cc__',
  ],
  'campaign-seal-8': [
    'Town sigils, Numbered stones | #### #### #### | moon=1:0,3:0,3:1 0:2=4 2:1=3 1:1=5',
    'aabb aabc cccc',
  ],
  'campaign-seal-9': [
    'Town sigils, Carved outlines, Numbered stones | .### #### ###. ##.. | moon=1:0,1:2,1:3 0:3=4 2:2=5 1:1=##/#. 3:1=##./.##/..#',
    '_abb cabb cab_ cc__',
  ],
  'campaign-seal-10': [
    'Town sigils, Ritual set | #### #### #### #### | moon=0:0,2:1,3:2,0:3 star=1:0,0:1,2:2,2:3 sun=3:0,1:1,0:2,3:3 eye=2:0,3:1,1:2,1:3 set=###/#..,###/.#.,###/.#.,##./.##',
    'aabb aabb ccdd ccdd',
  ],
};
const written = ({ board }: (typeof SEAL_STAGES)[number]) =>
  [
    rulesOf(board)
      .map(({ name }) => name)
      .join(', '),
    board.mask.join(' '),
    [
      ...(board.sigils ?? []).map(
        ({ sigil, cells }) => `${sigil}=${cells.join(',')}`,
      ),
      board.shapes &&
        `${board.shapes.from}=${board.shapes.list.map((mask) => mask.join('/')).join(',')}`,
      board.echo && 'echo',
      board.size && `size=${board.size}`,
      ...(board.numbers ?? []).map(({ cell, size }) => `${cell}=${size}`),
      ...(board.outlines ?? []).map(
        ({ cell, shape }) => `${cell}=${shape.join('/')}`,
      ),
    ]
      .filter(Boolean)
      .join(' '),
  ].join(' | ');
function wards(picture: string) {
  const found: Record<string, Cell[]> = {};
  picture.split(' ').forEach((row, y) =>
    row.split('').forEach((letter, x) => {
      if (letter !== '_') (found[letter] ??= []).push(cellAt(x, y));
    }),
  );
  return Object.values(found);
}

void test('the ten stages stand as they were drawn', () => {
  assert.deepEqual(
    SEAL_STAGES.map((stage) => [stage.id, written(stage)]),
    Object.entries(STAGES).map(([id, [text]]) => [id, text]),
  );
});

void test('no stage is above the first level, and only an answer solves it', () => {
  for (const { id, board: stored, answer } of SEAL_STAGES) {
    const { board, grid } = readBoard(JSON.parse(JSON.stringify(stored)));
    assert.equal(board.game, 'seal');
    const seal = sealOf(stored);
    assert.equal(contradiction(seal), undefined, id);
    assert.ok(isSealed(seal, answer) && holds(stored, answer), id);
    const near = wards(STAGES[id][1]);
    assert.equal(near.flat().length, grid.cells.length, id);
    assert.ok(!isSealed(seal, near) && !holds(stored, near), id);
    const effort = sealEffort(stored)!.effort;
    assert.equal(levelOf(effort, SEAL_LEVELS), 1, `${id}: ${effort}`);
    // Formed one after another, each ward of the answer is a whole one.
    const known = wardsFor(seal);
    answer.forEach((ward, i) =>
      assert.match(
        wardState(known, ward, answer.slice(0, i)),
        /^(ready|formed)$/,
        id,
      ),
    );
  }
});

void test('no two stages are one board turned, mirrored or renamed', () => {
  const boards = SEAL_STAGES.map(({ board }) => board);
  assert.equal(new Set(boards.map((board) => likeness(board).text)).size, 10);
  const outlines = new Set<string>(boards.map(({ mask }) => outlineName(mask)));
  for (const kind of ['rectangle', 'stepped or notched', 'with a hole'])
    assert.ok(outlines.has(kind), kind);
});

void test('the stages teach what they are there for', () => {
  const shapes = (stage: number) =>
    SEAL_STAGES[stage - 1].answer.map((ward) => shapeText(maskOf(ward)));
  // One shape of the bank comes twice and one is not used at all.
  const { board, answer } = SEAL_STAGES[4];
  assert.equal(new Set(shapes(5)).size, 2);
  assert.equal(board.shapes!.list.length, 3);
  assert.ok(isSealed(sealOf(board), answer));
  // The crooked shape stands two ways, and so does the echo.
  for (const stage of [4, 7]) {
    assert.equal(new Set(shapes(stage)).size, 1, `stage ${stage}`);
    const ways = SEAL_STAGES[stage - 1].answer.map((ward) =>
      maskOf(ward).join('/'),
    );
    assert.ok(new Set(ways).size > 1, `stage ${stage}`);
  }
  // Every answer to the numbers and outlines keeps them in the right wards.
  for (const stage of [8, 9]) {
    const { found, complete } = divisions(
      sealOf(SEAL_STAGES[stage - 1].board),
      {
        limit: Infinity,
      },
    );
    assert.ok(complete && found.length === 1, `stage ${stage}`);
  }
});

void test('dealing a board leaves the stages alone', () => {
  const before = JSON.stringify(SEAL_STAGES);
  for (const { id } of SEAL_STAGES) dealSeal(id, 1);
  assert.equal(JSON.stringify(SEAL_STAGES), before);
});
