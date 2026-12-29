import { BOARD_VERSION, inOrder, type SealBoard } from '../boards/boards.ts';
import type { RoomStage } from '../boards/dealing.ts';
import { cellAt, type Cell, type Mask } from '../boards/mask.ts';
import { SEAL_SIGILS } from '../boards/marks.ts';
import { shownShape } from './rules.ts';

export type SealStage = RoomStage<SealBoard, Cell[][]>;
type Rules = Omit<Partial<SealBoard>, 'game' | 'version' | 'mask' | 'sigils'>;

/** The squares under each letter of a drawing, the letters in order. */
function drawn(rows: readonly string[]) {
  const found = new Map<string, Cell[]>();
  rows.forEach((row, y) =>
    row.split('').forEach((letter, x) => {
      if (/[a-z]/.test(letter))
        found.set(letter, [...(found.get(letter) ?? []), cellAt(x, y)]);
    }),
  );
  return [...found].sort(([a], [b]) => (a < b ? -1 : 1));
}
/** The letters that stand for sigils in the drawings below. */
const LETTERS = { moon: 'm', star: 's', sun: 'n', eye: 'e', leaf: 'l' };
/**
 * A stage by its answer: each ward has a letter in `wards`, where `_` is no
 * stone. In `sigils` a stone has the letter of its sigil, or a dot.
 */
function stage(
  number: number,
  lesson: string,
  wards: string[],
  rules: Rules | ((answer: Cell[][]) => Rules),
  sigils?: string[],
): SealStage {
  const answer = drawn(wards).map(([, cells]) => cells);
  const stones = new Map(drawn(sigils ?? []));
  return {
    id: `campaign-seal-${number}`,
    lesson,
    board: {
      game: 'seal',
      version: BOARD_VERSION,
      mask: wards.map((row) => row.replace(/[^_]/g, '#').replace(/_/g, '.')),
      ...(sigils && {
        sigils: SEAL_SIGILS.flatMap((mark) => {
          const cells = stones.get(LETTERS[mark.sigil]);
          return cells ? [{ ...mark, cells }] : [];
        }),
      }),
      ...(typeof rules === 'function' ? rules(answer) : rules),
    },
    answer,
  };
}
/** The shapes of the answer as a set to use up. */
const itsShapes = (answer: Cell[][]): Rules => ({
  shapes: { from: 'set', list: inOrder(answer.map(shownShape)) },
});
const O4: Mask = ['##', '##'];

/** The first ten levels of Seal of Warding, all of difficulty 1. */
export const SEAL_STAGES: readonly SealStage[] = [
  stage(
    1,
    'Each ward is a pair: one of both sigils.',
    ['ab', 'ab', 'cd', 'cd'],
    {},
    ['ss', 'mm', 'ms', 'sm'],
  ),
  stage(
    2,
    'Each ward has one of all three sigils, and bends to reach them.',
    ['aacc', 'abcd', 'bbdd'],
    {},
    ['mnsn', 'snmn', 'msms'],
  ),
  stage(
    3,
    'Two shapes fill the ground, each used once.',
    ['aaa', 'bba', 'bb_'],
    itsShapes,
  ),
  stage(
    4,
    'The same crooked shape twice, and it has to be turned to fit.',
    ['__aa', '_aaa', 'bbb_', 'bb__'],
    itsShapes,
  ),
  stage(
    5,
    'A bank never runs out. One shape comes twice and one stays behind.',
    ['_aaa', 'bbbb', 'ccc_'],
    { shapes: { from: 'bank', list: [['###'], O4, ['####']] } },
    ['_m..', '.m..', '.m._'],
  ),
  stage(
    6,
    'Every ward has the same number of stones, whatever its shape.',
    ['aab', 'aab', 'ccb', 'ccb'],
    { size: 4 },
    ['.mm', 's..', 's.s', 'm..'],
  ),
  stage(
    7,
    'The first ward decides the shape of all the others.',
    ['_aaa', 'ca_b', 'cbbb', 'cc__'],
    { echo: true, size: 4 },
  ),
  stage(
    8,
    'A number tells the size of its own ward and of no other.',
    ['aabb', 'acbc', 'accc'],
    {
      numbers: [
        { cell: '0:2', size: 4 },
        { cell: '2:1', size: 3 },
        { cell: '1:1', size: 5 },
      ],
    },
    ['.m.m', '...m', '....'],
  ),
  stage(
    9,
    'Outlines tell the shape of their ward, and a number may agree with one.',
    ['_aab', 'cabb', 'cbb_', 'cc__'],
    {
      numbers: [
        { cell: '0:3', size: 4 },
        { cell: '2:2', size: 5 },
      ],
      outlines: [
        { cell: '1:1', shape: ['##', '#.'] },
        { cell: '3:1', shape: ['##.', '.##', '..#'] },
      ],
    },
    ['_m..', '....', '.m._', '.m__'],
  ),
  stage(
    10,
    'Four sigils and a set of four shapes, both at once.',
    ['aaab', 'cabb', 'ccbd', 'cddd'],
    itsShapes,
    ['msen', 'snme', 'nesm', 'mesn'],
  ),
];
