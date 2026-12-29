import test from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import {
  BOARD_VERSION,
  boardText,
  readBoard,
  type SealBoard,
  type SoulsBoard,
} from '../lib/puzzles/boards/boards.ts';
import {
  cellAt,
  cellBox,
  cellUnder,
  gridOf,
  isGroup,
  isPath,
  isStep,
  layoutOf,
  placeOf,
  positions,
  type Cell,
  type Mask,
} from '../lib/puzzles/boards/mask.ts';
import { openPuzzle } from '../lib/puzzles/attempts.ts';
import { campaignPuzzle } from '../lib/puzzles/campaign.ts';
import { boardKey } from '../lib/puzzles/key.ts';
import { DEFAULT_GENERATION } from '../lib/rite/generation-settings.ts';
import type { Level } from '../lib/rite/levels.ts';
import { createPuzzle, type StandalonePuzzle } from '../lib/rite/puzzle.ts';
import type { Pattern } from '../lib/rite/types.ts';

const SQUARE: Mask = ['#####', '#####', '#####', '#####', '#####'];
/** Four across and six down. */
const TALL: Mask = ['####', '####', '####', '####', '####', '####'];
/** Seven across, five down, a stepped edge and a hole in the middle. */
const STEPPED: Mask = ['..###..', '.#####.', '###.###', '.#####.', '...##..'];

const souls = (mask: Mask, ends: [Cell, Cell][]): SoulsBoard => ({
  game: 'souls',
  version: BOARD_VERSION,
  mask,
  pairs: ends.map(([soul, grave], i) => ({
    mark: `mark-${i}`,
    color: `color-${i}`,
    soul,
    grave,
  })),
});
const seal = (rules: Partial<SealBoard>, mask: Mask = STEPPED): SealBoard => ({
  game: 'seal',
  version: BOARD_VERSION,
  mask,
  ...rules,
});
/** Three pairs on seven by five: width, height and goal count all differ. */
const CHURCHYARD = souls(STEPPED, [
  ['2:0', '4:4'],
  ['0:2', '4:0'],
  ['6:2', '1:3'],
]);
const wire = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

void test('a square board, a tall one and a stepped one with a hole keep their squares through JSON', () => {
  for (const [mask, count, corners] of [
    [
      SQUARE,
      25,
      {
        '0:0': ['1:0', '0:1'],
        '2:2': ['2:1', '3:2', '2:3', '1:2'],
        '4:0': ['4:1', '3:0'],
        '4:4': ['4:3', '3:4'],
      },
    ],
    [
      TALL,
      24,
      {
        // The last column never runs on into the next row.
        '3:0': ['3:1', '2:0'],
        '0:1': ['0:0', '1:1', '0:2'],
        '3:5': ['3:4', '2:5'],
        '0:5': ['0:4', '1:5'],
      },
    ],
    [
      STEPPED,
      21,
      {
        '2:0': ['3:0', '2:1'],
        '4:0': ['4:1', '3:0'],
        '0:2': ['1:2'],
        '6:2': ['5:2'],
        // Around the hole at 3:2.
        '3:1': ['3:0', '4:1', '2:1'],
        '4:2': ['4:1', '5:2', '4:3'],
        '3:3': ['4:3', '3:4', '2:3'],
        '2:2': ['2:1', '2:3', '1:2'],
        '4:4': ['4:3', '3:4'],
      },
    ],
  ] as const) {
    const dealt = gridOf(mask);
    const played = gridOf(wire(dealt.mask));
    assert.equal(dealt.cells.length, count);
    assert.deepEqual(played.cells, dealt.cells);
    for (const cell of dealt.cells)
      assert.deepEqual(played.neighbors(cell), dealt.neighbors(cell));
    for (const [cell, near] of Object.entries(corners))
      assert.deepEqual(played.neighbors(cell as Cell), near);
  }
  assert.deepEqual([gridOf(TALL).width, gridOf(TALL).height], [4, 6]);
  assert.equal(gridOf(STEPPED).has('3:2'), false);
  assert.throws(() => gridOf(STEPPED).neighbors('3:2'), /no square 3:2/);
});

void test('a square keeps its name on a board that grows', () => {
  const small = gridOf(['###', '###']);
  const large = gridOf(['#####', '#####', '#####']);
  for (const cell of small.cells) assert.ok(large.has(cell));
  assert.deepEqual(small.neighbors('2:0'), ['2:1', '1:0']);
  assert.deepEqual(large.neighbors('2:0'), ['3:0', '2:1', '1:0']);
});

void test('a mask that is no board is refused', () => {
  for (const mask of [
    undefined,
    null,
    '###',
    [],
    [''],
    [3],
    ['##', '#'],
    ['##', '#x'],
    ['..', '..'],
    // A row and a column with nothing in them.
    ['##', '..'],
    ['.#', '.#'],
    // Two parts, and two that meet at a corner alone.
    ['#.#', '#.#'],
    ['#.', '.#'],
    ['#'.repeat(13)],
    Array.from({ length: 13 }, () => '#'),
  ])
    assert.throws(() => gridOf(mask), Error, JSON.stringify(mask));
});

void test('a move never crosses a hole, a corner or the edge of a row', () => {
  const grid = gridOf(STEPPED);
  assert.ok(isStep(grid, '2:2', '2:1'));
  for (const [from, to] of [
    ['2:2', '3:2'],
    ['2:2', '4:2'],
    ['2:0', '1:1'],
    ['6:2', '0:3'],
    ['4:0', '1:1'],
    ['2:2', '2:2'],
    ['3:2', '3:1'],
  ] as const)
    assert.equal(isStep(grid, from, to), false, `${from} to ${to}`);
  assert.ok(isPath(grid, ['2:2', '2:1', '3:1', '4:1', '4:2']));
  assert.equal(isPath(grid, ['2:2', '3:2', '4:2']), false);
  assert.equal(isPath(grid, ['2:1', '3:1', '2:1']), false);
  assert.equal(isPath(grid, []), false);
  assert.ok(isGroup(grid, ['2:0', '3:0', '3:1', '4:0']));
  assert.equal(isGroup(grid, ['2:0', '1:1']), false);
  assert.equal(isGroup(grid, ['2:0', '2:0']), false);
  assert.equal(isGroup(grid, ['2:0', '9:9']), false);
});

void test('a square is drawn where a finger finds it, at any size', () => {
  const grid = gridOf(STEPPED);
  for (const frame of [
    { width: 358, height: 420 },
    { width: 900, height: 300 },
  ]) {
    const layout = layoutOf(grid, frame);
    for (const cell of grid.cells) {
      const box = cellBox(layout, cell, 4);
      assert.ok(box.width > 0 && Math.abs(box.width - box.height) < 1e-9);
      assert.ok(box.left >= 0 && box.left + box.width <= frame.width);
      assert.ok(box.top >= 0 && box.top + box.height <= frame.height);
      for (const [x, y] of [
        [box.left, box.top],
        [box.left + box.width, box.top + box.height],
      ])
        assert.equal(cellUnder(grid, layout, { x, y }), cell);
    }
    const hole = cellBox(layout, '3:2');
    assert.equal(
      cellUnder(grid, layout, {
        x: hole.left + hole.width / 2,
        y: hole.top + hole.height / 2,
      }),
      undefined,
    );
    assert.equal(cellUnder(grid, layout, { x: -1, y: -1 }), undefined);
    assert.equal(
      cellUnder(grid, layout, { x: frame.width + 1, y: frame.height / 2 }),
      undefined,
    );
  }
});

/** Any connected board up to 7 by 7: squares joined on one by one. */
const masks = fc
  .array(fc.tuple(fc.nat(), fc.nat({ max: 3 })), { maxLength: 40 })
  .map((picks) => {
    const cells = new Set<Cell>(['3:3']);
    for (const [from, side] of picks) {
      const { x, y } = placeOf([...cells][from % cells.size]);
      const [dx, dy] = [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ][side];
      if (x + dx >= 0 && x + dx < 7 && y + dy >= 0 && y + dy < 7)
        cells.add(cellAt(x + dx, y + dy));
    }
    const places = [...cells].map(placeOf);
    const xs = places.map(({ x }) => x);
    const ys = places.map(({ y }) => y);
    const [left, top] = [Math.min(...xs), Math.min(...ys)];
    return Array.from({ length: Math.max(...ys) - top + 1 }, (_, y) =>
      Array.from({ length: Math.max(...xs) - left + 1 }, (_, x) =>
        cells.has(cellAt(x + left, y + top)) ? '#' : '.',
      ).join(''),
    );
  });

void test('any board comes back from JSON with the same squares and neighbors', () => {
  void fc.assert(
    fc.property(masks, (mask) => {
      const grid = gridOf(mask);
      const again = gridOf(wire(grid.mask));
      assert.deepEqual(again.mask, mask);
      assert.deepEqual(again.cells, grid.cells);
      const layout = layoutOf(grid, { width: 390, height: 500 });
      for (const cell of grid.cells) {
        assert.deepEqual(again.neighbors(cell), grid.neighbors(cell));
        const { x, y } = placeOf(cell);
        assert.equal(cellAt(x, y), cell);
        for (const near of grid.neighbors(cell)) {
          // Touching goes both ways, and is one step in one direction.
          assert.ok(grid.neighbors(near).includes(cell));
          const to = placeOf(near);
          assert.equal(Math.abs(to.x - x) + Math.abs(to.y - y), 1);
        }
        const { left, top, width } = cellBox(layout, cell);
        assert.equal(
          cellUnder(grid, layout, { x: left + width / 2, y: top + width / 2 }),
          cell,
        );
      }
      for (const turned of positions(mask))
        assert.equal(gridOf(turned).cells.length, grid.cells.length);
    }),
  );
});

void test('any Lost Souls board comes back from JSON as the same board', () => {
  void fc.assert(
    fc.property(
      masks.filter((mask) => gridOf(mask).cells.length > 3),
      fc.array(fc.nat(), { minLength: 4, maxLength: 4 }),
      (mask, picks) => {
        const left = [...gridOf(mask).cells];
        const [a, b, c, d] = picks.map(
          (pick) => left.splice(pick % left.length, 1)[0],
        );
        const board = souls(mask, [
          [a, b],
          [c, d],
        ]);
        const again = readBoard(wire(board)).board;
        assert.deepEqual(again, board);
        assert.equal(boardText(again), boardText(board));
      },
    ),
  );
});

const RULES: Partial<SealBoard> = {
  sigils: [
    { sigil: 'moon', color: 'silver', cells: ['2:0', '0:2'] },
    { sigil: 'star', color: 'gold', cells: ['4:0', '6:2'] },
  ],
  shapes: { from: 'set', list: [['##', '#.'], ['###']] },
  numbers: [
    { cell: '3:4', size: 4 },
    { cell: '1:3', size: 3 },
  ],
  outlines: [{ cell: '3:4', shape: ['##', '##'] }],
};

void test('a board with a square, a mark or a clue that cannot stand is refused before play', () => {
  assert.equal(readBoard(CHURCHYARD).grid.cells.length, 21);
  assert.equal(readBoard(seal(RULES)).grid.width, 7);
  const bad: Record<string, unknown> = {
    nothing: null,
    'no fields': [],
    'another version': { ...CHURCHYARD, version: 2 },
    'another game': { ...CHURCHYARD, game: 'board' },
    'an answer in it': { ...CHURCHYARD, solution: [] },
    'a rule nobody knows': seal({ ...RULES, twins: true } as never),
    'no mask': { ...CHURCHYARD, mask: undefined },
    'two parts': souls(['#.#'], [['0:0', '2:0']]),
    'no pairs': souls(STEPPED, []),
    'an end on the hole': souls(STEPPED, [['2:0', '3:2']]),
    'an end past the edge': souls(STEPPED, [['2:0', '7:2']]),
    'an end named by number': souls(STEPPED, [['2:0', 5 as never]]),
    'an end used twice': souls(STEPPED, [
      ['2:0', '4:4'],
      ['4:4', '4:0'],
    ]),
    'a soul on its own grave': souls(STEPPED, [['2:0', '2:0']]),
    'one mark for two pairs': {
      ...CHURCHYARD,
      pairs: CHURCHYARD.pairs.map((pair) => ({ ...pair, mark: 'moon' })),
    },
    'no rule at all': seal({}),
    'a sigil on no stone': seal({ sigils: [{ sigil: 'moon', cells: [] }] }),
    'two sigils on one stone': seal({
      sigils: [
        { sigil: 'moon', cells: ['2:0'] },
        { sigil: 'star', cells: ['2:0'] },
      ],
    }),
    'a ward of no stones': seal({ size: 0 }),
    'a ward larger than the board': seal({ size: 22 }),
    'half a stone': seal({ numbers: [{ cell: '2:0', size: 1.5 }] }),
    'a number off the board': seal({ numbers: [{ cell: '0:0', size: 2 }] }),
    'two numbers on one stone': seal({
      numbers: [
        { cell: '2:0', size: 2 },
        { cell: '2:0', size: 3 },
      ],
    }),
    'an outline in two parts': seal({
      outlines: [{ cell: '2:0', shape: ['#.', '.#'] }],
    }),
    'an empty tray': seal({ shapes: { from: 'set', list: [] } }),
    'a shape twice in the bank': seal({
      shapes: {
        from: 'bank',
        list: [
          ['##', '#.'],
          ['.#', '##'],
        ],
      },
    }),
  };
  for (const [why, board] of Object.entries(bad))
    assert.throws(() => readBoard(board), Error, why);
});

void test('names, colours and the order of a list leave a board the same', async () => {
  const relabeled: SoulsBoard = {
    ...CHURCHYARD,
    pairs: CHURCHYARD.pairs
      .map((pair, i) => ({ ...pair, mark: `rune-${9 - i}`, color: 'ash' }))
      .reverse(),
  };
  assert.equal(await boardKey(relabeled), await boardKey(CHURCHYARD));
  const same = seal({
    // Read from a page that wrote its fields in another order.
    outlines: [{ shape: ['##', '##'], cell: '3:4' }],
    numbers: [...RULES.numbers!].reverse(),
    // The same two shapes, one turned, in another order.
    shapes: {
      from: 'set',
      list: [
        ['#', '#', '#'],
        ['.#', '##'],
      ],
    },
    sigils: [
      { sigil: 'eye', cells: ['6:2', '4:0'] },
      { sigil: 'leaf', color: 'green', cells: ['2:0', '0:2'] },
    ],
  });
  assert.equal(await boardKey(same), await boardKey(seal(RULES)));
});

void test('another square, end, clue, rule or shape makes another board', async () => {
  const swapEnds = CHURCHYARD.pairs.map((pair) => ({ ...pair }));
  [swapEnds[0].grave, swapEnds[1].grave] = [
    swapEnds[1].grave,
    swapEnds[0].grave,
  ];
  const wider = ['..###..', '.#####.', '#######', '.#####.', '...##..'];
  const { sigils, numbers, outlines, shapes, ...none } = RULES;
  const boards = [
    CHURCHYARD,
    { ...CHURCHYARD, mask: wider },
    { ...CHURCHYARD, pairs: swapEnds },
    { ...CHURCHYARD, pairs: CHURCHYARD.pairs.slice(1) },
    // Mirrored: alike to look for in dealing, and still a board of its own.
    {
      ...CHURCHYARD,
      mask: STEPPED.map((row) => row.split('').reverse().join('')),
      pairs: CHURCHYARD.pairs.map((pair) => ({
        ...pair,
        soul: cellAt(6 - placeOf(pair.soul).x, placeOf(pair.soul).y),
        grave: cellAt(6 - placeOf(pair.grave).x, placeOf(pair.grave).y),
      })),
    },
    seal(RULES),
    seal(RULES, wider),
    seal({ ...RULES, echo: true }),
    seal({ ...RULES, size: 3 }),
    seal({ ...RULES, size: 4 }),
    seal({ ...none, numbers, outlines, shapes }),
    seal({ ...none, sigils, outlines, shapes }),
    seal({ ...none, sigils, numbers, shapes }),
    seal({ ...none, sigils, numbers, outlines }),
    seal({ ...RULES, numbers: [{ cell: '3:4', size: 5 }] }),
    seal({ ...RULES, outlines: [{ cell: '3:4', shape: ['####'] }] }),
    seal({ ...RULES, shapes: { ...shapes!, from: 'bank' } }),
    // One more copy of a shape in the tray.
    seal({
      ...RULES,
      shapes: { from: 'set', list: [...shapes!.list, ['###']] },
    }),
  ];
  for (const board of boards) readBoard(board);
  const keys = await Promise.all(boards.map(boardKey));
  assert.equal(new Set(keys).size, boards.length);
  // The version is part of the name.
  assert.match(boardText(CHURCHYARD), /^\[1,/);
});

/** Keys that players' solves, saves and challenges are stored under. */
const KNOWN: [Pattern, Level, 2 | undefined, string][] = [
  [
    'board',
    1,
    undefined,
    'de676558cbf13196be9a8f64966cd2eb175074097d2fe013ef359d2f15ab3cd8',
  ],
  [
    'board',
    8,
    undefined,
    '57f163546b7004669747648e753f92b47a575f68e64565e71f0becbbe42a797e',
  ],
  [
    'lab',
    4,
    undefined,
    'f6cf6db17c71fa528de295ea93c7781235ab40e46ae28e2a55002a08812bc81a',
  ],
  [
    'grid',
    2,
    undefined,
    'de28ad02c841a8384fb24fed3ad4a0e4fe97f2b6b99ec86662c0f9fa97b4ba78',
  ],
  [
    'grid',
    6,
    2,
    '4d0cccdb4325bbfe820d69725e81e3c00c891b3ccd7ddbeb9e6a38afed7771c1',
  ],
  [
    'ritual',
    4,
    undefined,
    '535d9bcc267b959bdf8a3f4a2ec9f8fd09eab7f5d1029fc89aa6f5b964cc8ecb',
  ],
];
const KNOWN_STAGES: ['board' | 'lab' | 'grid', number, string][] = [
  [
    'board',
    1,
    '703eda8c86f399f08377d9abb9ddb104021603b4b15ca12ebb5201ce0ccd1836',
  ],
  [
    'board',
    10,
    '8ee286237dc3b5b25b75958441aa885ec46cd75c42822778411c89adea832a6a',
  ],
  [
    'lab',
    1,
    'f7bc19d547ba3f7cb2cbc815816925a9359a87beb48d6b81300ae2d33e19cea0',
  ],
  [
    'lab',
    10,
    '7a687cee8838240354b4b7df3f6ce7be6f5f29e3aeb25ceaec644e81daac3dae',
  ],
  [
    'grid',
    1,
    '90663f8d7f42b74de4a74cf5f74a578c73b37136dda79879170865f2f4a9575f',
  ],
  [
    'grid',
    10,
    'ac3cf74821cc6be894c95bc6f9f651ad20c836a5ff25e96a0a6b29559471edcd',
  ],
];
/** A puzzle as it stands in a stored attempt or among saved puzzles. */
const STORED =
  '{"pattern":"lab","level":1,"difficulty":"easy","seed":"campaign-lab-1","revision":0,"campaignStage":1,"lab":{"vials":[{"id":"v0","shape":0,"layers":[0,0,4],"units":3},{"id":"v1","shape":6,"layers":[9,9,9],"units":3},{"id":"v2","shape":4,"layers":[],"units":3},{"id":"v3","shape":6,"layers":[4,0],"units":3},{"id":"v4","shape":5,"layers":[4],"units":3}],"par":3}}';

void test('links, campaign levels and stored puzzles keep the keys they have', async () => {
  for (const [pattern, level, edition, key] of KNOWN) {
    const puzzle = createPuzzle(
      { pattern, level, seed: 'known', edition },
      { revision: 0, settings: DEFAULT_GENERATION },
    );
    assert.equal(await boardKey(puzzle), key, `${pattern} ${level}`);
  }
  for (const [pattern, stage, key] of KNOWN_STAGES) {
    const puzzle = campaignPuzzle(pattern, stage);
    assert.equal(await boardKey(puzzle), key, `${pattern} stage ${stage}`);
    assert.equal(puzzle.seed, `campaign-${pattern}-${stage}`);
  }
  const stored = JSON.parse(STORED) as StandalonePuzzle;
  assert.deepEqual(stored, campaignPuzzle('lab', 1));
  assert.equal(await boardKey(stored), KNOWN_STAGES[2][2]);
  assert.deepEqual(openPuzzle(stored), { lab: { vials: stored.lab!.vials } });
});
