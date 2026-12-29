import assert from 'node:assert/strict';
import test from 'node:test';
import { BOARD_VERSION, type SealBoard } from '../lib/puzzles/boards/boards.ts';
import {
  cellAt,
  gridOf,
  type Cell,
  type Grid,
  type Mask,
} from '../lib/puzzles/boards/mask.ts';
import {
  contradiction,
  isSealed,
  maskOf,
  rulesOf,
  sealOf,
  setLeft,
} from '../lib/puzzles/seal/rules.ts';
import { divisions } from '../lib/puzzles/seal/solver.ts';
import { wardsFor, wardState } from '../lib/puzzles/seal/ward.ts';
import { rng } from '../lib/rite/random.ts';
import { holds, plainMask, plainShape } from './seal-oracle.ts';

type Rules = Omit<Partial<SealBoard>, 'game' | 'version' | 'mask'>;
const seal = (mask: Mask, rules: Rules): SealBoard => ({
  game: 'seal',
  version: BOARD_VERSION,
  mask,
  ...rules,
});
/** The squares under each letter of a picture; `_` is no stone, `.` is free. */
function groups(picture: string) {
  const found: Record<string, Cell[]> = {};
  picture.split(' ').forEach((row, y) =>
    row.split('').forEach((letter, x) => {
      if (letter !== '_' && letter !== '.')
        (found[letter] ??= []).push(cellAt(x, y));
    }),
  );
  return found;
}
const wards = (picture: string) => Object.values(groups(picture));
const maskIn = (picture: string): Mask =>
  picture.split(' ').map((row) => row.replace(/[^_]/g, '#').replace(/_/g, '.'));
const sigilsIn = (picture: string): SealBoard['sigils'] =>
  Object.entries(groups(picture)).map(([sigil, cells]) => ({ sigil, cells }));
const state = (board: SealBoard, group: string, formed = '') =>
  wardState(wardsFor(sealOf(board)), groups(group).x, wards(formed));

/** All the ways to split a grid into groups that hang together. */
function* everySplit(grid: Grid): Generator<Cell[][]> {
  function* split(left: readonly Cell[]): Generator<Cell[][]> {
    if (!left.length) {
      yield [];
      return;
    }
    const groups: Cell[][] = [];
    const seen = new Set<string>();
    const grow = (group: Cell[]) => {
      const key = [...group].sort().join();
      if (seen.has(key)) return;
      seen.add(key);
      groups.push(group);
      for (const cell of group)
        for (const near of grid.neighbors(cell))
          if (left.includes(near) && !group.includes(near))
            grow([...group, near]);
    };
    grow([left[0]]);
    for (const group of groups)
      for (const rest of split(left.filter((cell) => !group.includes(cell))))
        yield [group, ...rest];
  }
  yield* split(grid.cells);
}
const named = (split: Cell[][]) =>
  split
    .map((ward) => [...ward].sort().join(' '))
    .sort()
    .join(' | ');

/** Rules that some split of the grid keeps, or nearly keeps. */
function anyRules(split: Cell[][], random: () => number): Rules {
  const rules: Rules = {};
  const some = (share: number) => random() < share;
  const off = () => (some(0.15) ? 1 : 0);
  const smallest = Math.min(...split.map((ward) => ward.length));
  if (some(0.4)) {
    const bags = split.map((ward) => [...ward].sort(() => random() - 0.5));
    rules.sigils = Array.from(
      { length: 1 + Math.floor(random() * Math.min(smallest, 3)) },
      (_, i) => ({ sigil: `sigil ${i}`, cells: bags.map((bag) => bag[i]) }),
    );
  }
  if (some(0.5)) {
    const list = split.map(maskOf);
    if (some(0.5)) rules.shapes = { from: 'set', list };
    else {
      const known = new Set<string>();
      rules.shapes = {
        from: 'bank',
        list: [...list, ['##', '#.']].filter((mask) => {
          const shape = plainMask(mask);
          return !known.has(shape) && known.add(shape);
        }),
      };
    }
  }
  if (some(0.2)) rules.echo = true;
  if (some(0.2)) rules.size = split[0].length;
  const clued = split.filter(() => some(0.5));
  if (some(0.4) && clued.length)
    rules.numbers = clued.map((ward) => ({
      cell: ward[0],
      size: ward.length + off(),
    }));
  if (some(0.4) && clued.length)
    rules.outlines = clued.map((ward) => ({
      cell: ward.at(-1)!,
      shape: maskOf(off() ? split[0] : ward),
    }));
  return Object.keys(rules).length ? rules : { size: split[0].length };
}

void test('the solver finds what trying every division finds, each once', () => {
  const random = rng('every division');
  const grids = [
    ['###', '###', '###'],
    ['####', '#..#', '####'],
    ['.##.', '####', '.##.'],
    ['####', '####'],
    ['##.', '.##', '###'],
  ].map(gridOf);
  const kinds = { none: 0, one: 0, many: 0 };
  for (const grid of grids) {
    const splits = [...everySplit(grid)];
    for (let i = 0; i < 60; i++) {
      const from = splits[Math.floor(random() * splits.length)];
      const board = seal(grid.mask, anyRules(from, random));
      const right = splits.filter((split) => holds(board, split));
      const given = divisions(sealOf(board), { limit: Infinity });
      const name = JSON.stringify(board);
      assert.ok(given.complete, name);
      assert.deepEqual(
        given.found.map(named).sort(),
        right.map(named).sort(),
        name,
      );
      if (contradiction(sealOf(board))) assert.equal(right.length, 0, name);
      kinds[right.length > 1 ? 'many' : right.length ? 'one' : 'none']++;
    }
  }
  for (const count of Object.values(kinds))
    assert.ok(count > 20, JSON.stringify(kinds));
});

void test('a group of stones is judged by every ward it could become', () => {
  const random = rng('every group');
  const grid = gridOf(['###', '###', '##.']);
  const splits = [...everySplit(grid)];
  const seen: Record<string, number> = {};
  for (let i = 0; i < 40; i++) {
    const from = splits[Math.floor(random() * splits.length)];
    const rules = anyRules(from, random);
    // What the other wards leave is another matter; here none are formed.
    const alone = { ...rules, echo: undefined };
    const board = seal(grid.mask, rules);
    const known = wardsFor(sealOf(board));
    const everyGroup = new Map(
      splits.flat().map((group) => [[...group].sort().join(' '), group]),
    );
    const right = [...everyGroup.values()].filter((group) => {
      const listed = rules.shapes?.list.map(plainMask);
      const inside = <T extends { cell: Cell }>(clues?: T[]) =>
        (clues ?? []).filter(({ cell }) => group.includes(cell));
      return (
        (alone.size === undefined || group.length === alone.size) &&
        (!listed || listed.includes(plainShape(group))) &&
        (alone.sigils ?? []).every(
          ({ cells }) =>
            group.filter((cell) => cells.includes(cell)).length === 1,
        ) &&
        inside(alone.numbers).every(({ size }) => size === group.length) &&
        inside(alone.outlines).every(
          ({ shape }) => plainMask(shape) === plainShape(group),
        )
      );
    });
    for (const group of everyGroup.values()) {
      const around = right.filter((ward) =>
        group.every((cell) => ward.includes(cell)),
      );
      const whole = around.some((ward) => ward.length === group.length);
      const expected = !around.length
        ? 'invalid'
        : !whole
          ? 'growing'
          : around.length > 1
            ? 'ready'
            : 'formed';
      assert.equal(wardState(known, group), expected, JSON.stringify(rules));
      seen[expected] = (seen[expected] ?? 0) + 1;
    }
  }
  assert.equal(Object.keys(seen).length, 4, JSON.stringify(seen));
});

const L4: Mask = ['###', '#..'];
/** Rule packs, each with a division that restores the seal and near misses. */
const PACKS: Record<
  string,
  { board: SealBoard; right: string; wrong: string[] }
> = {
  'five sigils and a set of five shapes': {
    board: seal(maskIn('..... ..... ..... ..... .....'), {
      sigils: sigilsIn('smmel eselu uuess lmmlu lemsu'),
      shapes: {
        from: 'set',
        list: [
          ['##.', '###'],
          ['###', '..#', '..#'],
          ['#####'],
          ['#.', '#.', '#.', '##'],
          ['#..', '###', '#..'],
        ],
      },
    }),
    right: 'debbb deeeb deaab ddaaa ccccc',
    wrong: [
      // One stone more here and one less there.
      'debbb deeeb deaab cdaaa ccccc',
      // The same shapes with two sigils of a kind in a ward.
      'ccccc debbb deeeb deaab ddaaa',
    ],
  },
  'echo and size four around a hole': {
    board: seal(maskIn('..... .___. .___. .___. .....'), {
      echo: true,
      size: 4,
    }),
    right: 'aaabb a___b d___b d___c ddccc',
    wrong: ['aabbb a___b d___b d___c ddccc'],
  },
  'echo and size four on a square': {
    board: seal(maskIn('.... .... .... ....'), { echo: true, size: 4 }),
    right: 'aabb aabb ccdd ccdd',
    wrong: ['aaaa bbcc bbcc dddd'],
  },
  'numbers and outlines on wards of all sizes': {
    board: seal(maskIn('.... .... ....'), {
      numbers: [
        { cell: '0:0', size: 3 },
        { cell: '3:2', size: 1 },
      ],
      outlines: [
        { cell: '3:0', shape: ['##', '##'] },
        { cell: '0:2', shape: ['###', '.#.'] },
      ],
    }),
    right: 'aabb acbb cccd',
    wrong: ['aabb ccbb cccd', 'aabb accb cccd', 'aabb acbb cccc'],
  },
  'sigils alone, with plain stones': {
    board: seal(maskIn('.... .... ....'), {
      sigils: sigilsIn('m.m. .s.s m..s'),
    }),
    right: 'aabb aabb cccc',
    wrong: ['aabb aabc cccc', 'aabb ccbb cccc', 'aaaa aaaa cccc'],
  },
};
void test('each pack of rules holds for its seal and not for a near miss', () => {
  for (const [name, { board, right, wrong }] of Object.entries(PACKS)) {
    const known = sealOf(board);
    assert.equal(contradiction(known), undefined, name);
    assert.ok(isSealed(known, wards(right)), name);
    assert.ok(holds(board, wards(right)), name);
    for (const near of wrong) {
      assert.ok(!isSealed(known, wards(near)), `${name}: ${near}`);
      assert.ok(!holds(board, wards(near)), `${name}: ${near}`);
    }
    assert.equal(divisions(known).found.length, 1, name);
  }
});

void test('a seal needs every stone in one whole ward', () => {
  const known = sealOf(seal(maskIn('.... ....'), { size: 4 }));
  assert.ok(isSealed(known, wards('aabb aabb')));
  for (const [name, split] of [
    ['a stone is left out', [wards('aabb aabb')[0]]],
    ['a stone is in two wards', [...wards('aabb aabb'), ...wards('aaaa ....')]],
    ['two stones only touch at a corner', wards('aaab bbba')],
    ['a stone is not on the board', [['0:0', '1:0', '2:0', '9:9']]],
  ] as [string, Cell[][]][])
    assert.ok(!isSealed(known, split), name);
});

void test('a listed shape may be turned and flipped every way', () => {
  const mask = maskIn('.... .... .... ....');
  for (const from of ['set', 'bank'] as const) {
    const board = seal(mask, { shapes: { from, list: [L4, ['##', '##']] } });
    for (const way of [
      'xxx. x...',
      'xxx. ..x.',
      'xx.. x... x...',
      'xx.. .x.. .x..',
      '..x. xxx.',
      'x... xxx.',
      'x... x... xx..',
      '.x.. .x.. xx..',
    ])
      assert.equal(state(board, way), 'formed', `${from}: ${way}`);
    assert.equal(state(board, 'xxxx'), 'invalid', `${from}: not listed`);
    assert.equal(state(board, 'xx.. ..xx'), 'invalid', `${from}: a corner`);
    // The second of a shape: a bank has more of it, and this set does not.
    assert.equal(
      state(board, '.... x... xxx.', 'aaa. ..a.'),
      from === 'set' ? 'invalid' : 'formed',
    );
  }
});

void test('a set is used up and a bank is not', () => {
  const mask = maskIn('.... ....');
  const list = [['##', '##'], ['####']];
  assert.ok(
    isSealed(sealOf(seal(mask, { shapes: { from: 'bank', list } })), [
      ...wards('aabb aabb'),
    ]),
  );
  assert.ok(
    !isSealed(
      sealOf(seal(mask, { shapes: { from: 'set', list } })),
      wards('aabb aabb'),
    ),
  );
  const twice = sealOf(
    seal(mask, { shapes: { from: 'set', list: [list[1], list[0], list[1]] } }),
  );
  assert.deepEqual(setLeft(twice, []), [true, true, true]);
  assert.deepEqual(setLeft(twice, wards('aaaa')), [false, true, true]);
  assert.deepEqual(setLeft(twice, wards('aaaa bbbb')), [false, true, false]);
  const bank = sealOf(seal(mask, { shapes: { from: 'bank', list } }));
  assert.equal(setLeft(bank, []), undefined);
});

void test('all the clues in a ward have to agree', () => {
  const mask = maskIn('.... ....');
  const numbers = (second: number) =>
    seal(mask, {
      numbers: [
        { cell: '0:0', size: 4 },
        { cell: '1:1', size: second },
      ],
    });
  assert.equal(state(numbers(4), 'xx.. xx..'), 'formed');
  assert.equal(state(numbers(3), 'xx.. xx..'), 'invalid');
  assert.equal(state(numbers(3), 'xx.. ....'), 'growing');
  const outlines = (second: Mask) =>
    seal(mask, {
      outlines: [
        { cell: '0:0', shape: L4 },
        { cell: '1:0', shape: second },
      ],
    });
  assert.equal(state(outlines(['##', '.#', '.#']), 'xxx. x...'), 'formed');
  assert.equal(state(outlines(['##', '##']), 'xxx. x...'), 'invalid');
  // A number and an outline in one ward.
  const both = seal(mask, {
    numbers: [{ cell: '0:0', size: 4 }],
    outlines: [{ cell: '2:0', shape: L4 }],
  });
  assert.equal(state(both, 'xxx. x...'), 'formed');
  assert.equal(state(both, 'xxxx ....'), 'invalid');
});

void test('a ward that may still grow is not taken for finished', () => {
  const board = seal(maskIn('.... ....'), {
    shapes: { from: 'bank', list: [['##'], ['###'], L4] },
  });
  assert.equal(state(board, 'x... ....'), 'growing');
  assert.equal(state(board, 'xx.. ....'), 'ready');
  assert.equal(state(board, 'xxx. ....'), 'ready');
  assert.equal(state(board, 'xxx. x...'), 'formed');
  // Another ward in the way can be lifted, so it does not finish this one.
  assert.equal(state(board, 'xx.. ....', '..aa aaaa'), 'ready');
  assert.equal(state(board, 'xx.. ....', '.aaa ....'), 'invalid');
});

void test('Echo wards keep a shape only while one of them stands', () => {
  const board = seal(maskIn('.... .... ....'), { echo: true });
  const line = 'xx.. ....';
  const corner = '.... x... xx..';
  assert.equal(state(board, corner, 'aa.. .... ....'), 'invalid');
  assert.equal(state(board, '.... .... xx..', 'aa.. .... ....'), 'formed');
  assert.equal(state(board, '.... .... xx..', 'aab. ..b. ....'), 'formed');
  // One of two is lifted: the other holds the shape. Both: any shape will do.
  assert.equal(state(board, corner, '..b. ..b. ....'), 'invalid');
  assert.equal(state(board, corner), 'ready');
  assert.equal(state(board, line), 'ready');
});

void test('running out of work is not the same as having no answer', () => {
  const none = seal(maskIn('.... .... ....'), {
    size: 3,
    shapes: { from: 'bank', list: [['##', '#.'], ['###']] },
    numbers: [
      { cell: '0:0', size: 3 },
      { cell: '1:0', size: 2 },
    ],
  });
  const proof = divisions(sealOf(none));
  assert.deepEqual([proof.complete, proof.found], [true, []]);
  const { board, right } = PACKS['five sigils and a set of five shapes'];
  assert.ok(right);
  for (const short of [{ most: 5 }, { list: 5 }]) {
    const given = divisions(
      sealOf('list' in short ? { ...board, shapes: undefined } : board),
      short,
    );
    assert.deepEqual([given.complete, given.found], [false, []]);
  }
  const vague = wardsFor(sealOf(seal(maskIn('.... ....'), { size: 4 })), 5);
  assert.equal(wardState(vague, ['0:0']), 'unsure');
});

void test('rules that cannot hold together are found by counting', () => {
  const mask = maskIn('.... ....');
  const O: Mask = ['##', '##'];
  const cases: [Rules, string][] = [
    [{ size: 3 }, 'the stones do not divide by the size'],
    [
      { size: 4, numbers: [{ cell: '0:0', size: 3 }] },
      'a number is not the size',
    ],
    [
      { size: 4, outlines: [{ cell: '0:0', shape: ['##'] }] },
      'an outline is not of the size',
    ],
    [{ size: 2, sigils: sigilsIn('msu.') }, 'more sigils than stones'],
    [
      { sigils: sigilsIn('msm. ....') },
      'the rules ask for two numbers of wards',
    ],
    [
      { size: 4, sigils: sigilsIn('m... ....') },
      'the rules ask for two numbers of wards',
    ],
    [
      { shapes: { from: 'set', list: [O] } },
      'the set does not cover the stones',
    ],
    [
      { shapes: { from: 'set', list: [O, L4] }, echo: true },
      'the set has two shapes to echo',
    ],
    [
      { shapes: { from: 'set', list: [['#####'], ['###']] }, size: 4 },
      'a shape of the set is not of the size',
    ],
    [
      { shapes: { from: 'bank', list: [['##']] }, size: 4 },
      'no shape is of the size',
    ],
    [
      {
        shapes: { from: 'bank', list: [O] },
        outlines: [{ cell: '0:0', shape: L4 }],
      },
      'an outline is not listed',
    ],
    [
      {
        echo: true,
        outlines: [
          { cell: '0:0', shape: L4 },
          { cell: '3:0', shape: O },
        ],
      },
      'two outlines cannot echo',
    ],
    [
      {
        echo: true,
        numbers: [
          { cell: '0:0', size: 4 },
          { cell: '3:0', size: 2 },
        ],
      },
      'two numbers cannot echo',
    ],
    [
      {
        numbers: [{ cell: '0:0', size: 3 }],
        outlines: [{ cell: '0:0', shape: O }],
      },
      'a number and an outline on one stone disagree',
    ],
  ];
  for (const [rules, why] of cases) {
    const known = sealOf(seal(mask, rules));
    assert.equal(contradiction(known), why);
    assert.deepEqual(divisions(known).found, [], why);
  }
});

void test('the rules shown are the active ones and no others', () => {
  const mask = maskIn('.... ....');
  const list = [L4, L4];
  const shown = (rules: Rules) =>
    rulesOf(seal(mask, rules)).map(({ name }) => name);
  assert.deepEqual(shown({ sigils: sigilsIn('m..m') }), ['Town sigils']);
  assert.deepEqual(shown({ shapes: { from: 'set', list } }), ['Ritual set']);
  assert.deepEqual(shown({ shapes: { from: 'bank', list } }), ['Shape bank']);
  assert.deepEqual(shown({ echo: true, size: 4 }), [
    'Echo wards',
    'Binding size',
  ]);
  assert.deepEqual(
    shown({
      numbers: [{ cell: '0:0', size: 4 }],
      outlines: [{ cell: '0:0', shape: L4 }],
    }),
    ['Carved outlines', 'Numbered stones'],
  );
  // Turning is said once, and only where there is something to turn.
  for (const [rules, times] of [
    [{ shapes: { from: 'set', list }, echo: true }, 1],
    [{ size: 4, sigils: sigilsIn('m..m') }, 0],
  ] as [Rules, number][]) {
    const text = rulesOf(seal(mask, rules))
      .map((rule) => rule.text)
      .join(' ');
    assert.equal(text.split('turned and flipped').length - 1, times);
    assert.ok(!('sigils' in rules) || text.includes('Plain stones'));
  }
});
