import { BOARD_VERSION, type SoulsBoard } from '../boards/boards.ts';
import type { RoomStage } from '../boards/dealing.ts';
import type { Cell, Mask } from '../boards/mask.ts';
import { SOUL_MARKS } from '../boards/marks.ts';

export type SoulsStage = RoomStage<SoulsBoard, Cell[][]>;

/** A stage by its answer: each path starts at a soul and ends at its grave. */
function stage(
  number: number,
  lesson: string,
  mask: Mask,
  ...paths: string[]
): SoulsStage {
  const answer = paths.map((path) => path.split(' ') as Cell[]);
  return {
    id: `campaign-souls-${number}`,
    lesson,
    board: {
      game: 'souls',
      version: BOARD_VERSION,
      mask,
      pairs: answer.map((path, i) => ({
        ...SOUL_MARKS[i],
        soul: path[0],
        grave: path.at(-1)!,
      })),
    },
    answer,
  };
}

/** The first ten levels of Lost Souls, all of difficulty 1. */
export const SOULS_STAGES: readonly SoulsStage[] = [
  stage(
    1,
    'Two souls walk straight home along a lane.',
    ['#####', '#####'],
    '0:0 1:0 2:0 3:0 4:0',
    '0:1 1:1 2:1 3:1 4:1',
  ),
  stage(
    2,
    'A grave stands in the way, and the path turns the corner around it.',
    ['###', '###', '###'],
    '0:0 1:0 2:0 2:1 2:2',
    '0:2 1:2 1:1',
  ),
  stage(
    3,
    'Two straight paths would cross. One of them bends around the other.',
    ['######', '######', '######'],
    '5:0 5:1 5:2 4:2 3:2 3:1 2:1 1:1',
    '2:0 3:0 4:0 4:1',
  ),
  stage(
    4,
    'From the soul many ways look right. From the grave there is one.',
    ['###', '###', '###', '###', '###', '###'],
    '0:0 0:1 0:2 0:3 0:4 0:5 1:5 2:5',
    '1:4 2:4 2:3 2:2 2:1 2:0',
  ),
  stage(
    5,
    'The edge of the ground is stepped, and paths follow the steps.',
    ['..###', '.####', '#####', '####.', '###..'],
    '3:0 3:1 4:1',
    '4:2 3:2 3:3 2:3 2:4 1:4 0:4',
    '2:1 2:2 1:2 1:3',
  ),
  stage(
    6,
    'Both ways around the island lead home.',
    ['#####', '#...#', '#####', '#####'],
    '0:0 1:0 2:0 3:0 4:0 4:1 4:2',
    '1:3 2:3 3:3 4:3',
  ),
  stage(
    7,
    'Only one soul needs the narrow gate. The others keep clear of it.',
    ['###.##', '######', '###.##'],
    '1:1 1:0 2:0',
    '5:0 4:0 4:1 3:1 2:1 2:2',
    '4:2 5:2 5:1',
  ),
  stage(
    8,
    'It helps to set a path aside and come back to it.',
    ['#####', '#####', '#####', '#####'],
    '0:0 1:0 2:0',
    '3:2 3:3 2:3 1:3 0:3',
    '1:2 2:2 2:1 3:1 4:1 4:2 4:3',
  ),
  stage(
    9,
    'A long way around the outside leaves the short way free.',
    ['#####', '#####', '#####'],
    '1:1 1:2 2:2 3:2 4:2 4:1 4:0',
    '2:1 2:0 1:0 0:0',
  ),
  stage(
    10,
    'Two souls want the same gap beside the missing ground.',
    ['.###.', '#####', '##.##', '#####', '.###.'],
    '0:1 0:2 0:3',
    '2:1 3:1 3:2',
    '2:0 1:0 1:1 1:2 1:3 2:3 3:3 4:3',
  ),
];
