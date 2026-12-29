import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { UserError } from '../lib/http/response.ts';
import {
  readBoard,
  shapeText,
  inOrder,
  type RoomBoard,
  type SealBoard,
  type SoulsBoard,
} from '../lib/puzzles/boards/boards.ts';
import { ROOM_LEVELS, type RoomLevel } from '../lib/puzzles/boards/dealing.ts';
import { gridOf } from '../lib/puzzles/boards/mask.ts';
import { likeness, turnedBoard } from '../lib/puzzles/boards/variety.ts';
import { gameLevels, ROOM_ONLY } from '../lib/puzzles/games.ts';
import { boardKey } from '../lib/puzzles/key.ts';
import { dealRoomPuzzle, ROOM_REVISION } from '../lib/puzzles/room-deals.ts';
import { dealSeal } from '../lib/puzzles/seal/deal.ts';
import { sealEffort } from '../lib/puzzles/seal/effort.ts';
import { SEAL_RESERVE } from '../lib/puzzles/seal/reserve.ts';
import { dealSouls } from '../lib/puzzles/souls/deal.ts';
import { soulsEffort } from '../lib/puzzles/souls/effort.ts';
import { SOULS_RESERVE } from '../lib/puzzles/souls/reserve.ts';
import {
  audit,
  dealAll,
  problems,
  reserveProblems,
  SUBJECTS,
  type Game,
} from './room-boards-audit.ts';

const GAMES: Game[] = ['souls', 'seal'];
const seeds = (name: string, count: number) =>
  Array.from({ length: count }, (_, i) => `${name} ${i}`);
const digest = (board: RoomBoard) =>
  createHash('sha256').update(JSON.stringify(board)).digest('hex').slice(0, 12);

/**
 * Boards that links and attempts already point at. When this fails, a change
 * deals other boards from old seeds: it needs a revision of its own in
 * `lib/puzzles/room-deals.ts`, and these stay as they are.
 */
const DEALT: Record<Game, Record<RoomLevel, Record<string, string>>> = {
  souls: {
    1: {
      candle: '5354212117e7',
      gate: '246870628af8',
      marsh: '7cee256b84ac',
      raven: '60b9646556b3',
    },
    2: {
      candle: '5d20ae7efaaf',
      gate: '9db2ced391f1',
      marsh: '36f283786fcd',
      raven: 'd6996d6955cf',
    },
    3: {
      candle: '764a2c0576a0',
      gate: '955c37bd8353',
      marsh: '01e1a6ed59f5',
      raven: '895374b461ab',
    },
    4: {
      candle: '17baedea5b17',
      gate: 'f6d37f9590be',
      marsh: 'a24db6e4e37e',
      raven: '222dc0378392',
      'fallback 25': 'e024afac3875',
    },
  },
  seal: {
    1: {
      candle: 'd9ad4fba5ea5',
      gate: 'd77d30dd7669',
      marsh: '12f20c0f8c8f',
      raven: '01c9ae6fd53d',
    },
    2: {
      candle: '70fb9e8dab8b',
      gate: '02d3f1236f19',
      marsh: '24259844d5ae',
      raven: '1b030709481a',
    },
    3: {
      candle: 'b0a522a8dfe8',
      gate: '7815267403c4',
      marsh: '9ee6d8059a08',
      raven: '68bb6215597a',
    },
    4: {
      candle: '080d1e907ff1',
      gate: 'ccd501ae47d6',
      marsh: 'bfce4122ea67',
      raven: '6e7e62026c99',
    },
  },
};
void test('a seed deals the board it always has', async () => {
  for (const game of GAMES)
    for (const level of ROOM_LEVELS)
      for (const [seed, known] of Object.entries(DEALT[game][level])) {
        const request = { pattern: game, level, seed, revision: 1 };
        const { board, answer } = dealRoomPuzzle(request);
        assert.equal(digest(board), known, `${game} ${level} ${seed}`);
        assert.deepEqual(dealRoomPuzzle(request).answer, answer);
        // Stored and read back it is the same board, with all it asks for.
        const stored = readBoard(JSON.parse(JSON.stringify(board))).board;
        assert.deepEqual(stored, board);
        assert.equal(await boardKey(stored), await boardKey(board));
      }
});

void test('a request without a revision is dealt by the newest', () => {
  const puzzle = dealRoomPuzzle({ pattern: 'souls', level: 1, seed: 'gate' });
  assert.equal(puzzle.revision, ROOM_REVISION);
  for (const revision of [0, ROOM_REVISION + 1])
    assert.throws(
      () =>
        dealRoomPuzzle({ pattern: 'seal', level: 1, seed: 'gate', revision }),
      UserError,
    );
  for (const pattern of Object.keys(ROOM_ONLY) as Game[]) {
    assert.deepEqual(gameLevels(pattern), ROOM_LEVELS);
    assert.throws(
      () => dealRoomPuzzle({ pattern, level: 5, seed: 'gate' }),
      UserError,
    );
  }
});

for (const game of GAMES) {
  void test(`${game}: boards of every level are right, of the level and repeatable`, () => {
    for (const level of ROOM_LEVELS) {
      const own = seeds('sample', level === 4 ? 4 : 10);
      const dealt = dealAll(game, level, own);
      assert.deepEqual(
        dealt.filter(({ wrong }) => wrong),
        [],
      );
      const again = own.map((seed) => SUBJECTS[game].deal(seed, level));
      assert.deepEqual(
        again.map(({ board }) => board),
        dealt.map(({ board }) => board),
      );
    }
  });

  void test(`${game}: many boards are as varied as they should be [slow]`, () => {
    const rows = ROOM_LEVELS.map((level) =>
      audit(game, level, seeds('varied', 60)),
    );
    assert.deepEqual(problems(rows), []);
  });

  void test(`${game}: the audit sees a dealer that only changes colours`, () => {
    const real = SUBJECTS[game];
    const row = audit(game, 1, seeds('painted', 30), {
      ...real,
      deal(seed, level) {
        const { board, ...rest } = real.deal('one', level);
        const paint = (mark: object, i: number) => ({
          ...mark,
          color: `${seed} ${i}`,
        });
        const painted =
          board.game === 'souls'
            ? { ...board, pairs: board.pairs.map(paint) as never }
            : { ...board, sigils: board.sigils?.map(paint) as never };
        return { ...rest, board: JSON.parse(JSON.stringify(painted)) };
      },
    });
    assert.deepEqual(row.broken, []);
    assert.equal(row.alike, 29);
    const found = problems([row]).join('\n');
    assert.match(found, /29 of 30 boards are like another/);
    assert.match(found, /an outline is missing/);
  });

  void test(`${game}: the audit sees levels that are mixed up`, () => {
    const real = SUBJECTS[game];
    const swapped = { 1: 2, 2: 1, 3: 3, 4: 4 } as const;
    const rows = ([1, 2] as const).map((level) =>
      audit(game, level, seeds('swapped', 12), {
        ...real,
        deal: (seed, level) => real.deal(seed, swapped[level]),
      }),
    );
    const found = problems(rows).join('\n');
    assert.match(found, /its effort is/);
    assert.match(found, /its middle effort is not above the last/);
    assert.equal(rows[1].broken.length, 12);
  });
}

const SOULS = {
  deal: dealSouls,
  reserve: SOULS_RESERVE,
  effort: (board: RoomBoard) => soulsEffort(board as SoulsBoard),
};
const SEAL = {
  deal: dealSeal,
  reserve: SEAL_RESERVE,
  effort: (board: RoomBoard) => sealEffort(board as SealBoard),
};
void test('a deal out of tries is a checked board of the same level', () => {
  for (const [game, { deal, reserve }] of [
    ['souls', SOULS],
    ['seal', SEAL],
  ] as const) {
    assert.deepEqual(reserveProblems(game, reserve), []);
    for (const level of ROOM_LEVELS) {
      const texts = new Set(
        reserve[level].map((board) => likeness(board).text),
      );
      assert.ok(texts.size >= 10);
      const dealt = seeds('short', 6).map((seed) => {
        const short = deal(seed, level, { tries: 0 });
        assert.ok(short.notes.reserve);
        assert.deepEqual(deal(seed, level, { tries: 0 }), short);
        assert.ok(texts.has(likeness(short.board).text));
        assert.equal(
          SUBJECTS[game].replay(short.board, short.answer),
          undefined,
        );
        return digest(short.board);
      });
      assert.ok(new Set(dealt).size > 3, `${game} ${level}`);
    }
  }
});

void test('a reserve board that is wrong is never dealt', () => {
  const [easy] = SOULS_RESERVE[1];
  const [hard] = SOULS_RESERVE[4];
  // No answer: the paths of these two would have to cross.
  const crossed: SoulsBoard = {
    ...easy,
    mask: ['###', '###', '###'],
    pairs: [
      { mark: 'moon', soul: '0:0', grave: '2:2' },
      { mark: 'star', soul: '2:0', grave: '0:2' },
    ],
  };
  const impossible: SealBoard = {
    game: 'seal',
    version: 1,
    mask: ['###', '###'],
    size: 4,
  };
  for (const seed of seeds('checked', 5)) {
    const { board } = dealSouls(seed, 1, {
      tries: 0,
      reserve: [crossed, hard, easy],
    });
    assert.equal(likeness(board).text, likeness(easy).text);
    // With nothing left there is an error to try again after, and no board.
    for (const attempt of [
      () => dealSouls(seed, 1, { tries: 0, reserve: [crossed, hard] }),
      () => dealSouls(seed, 1, { tries: 0, reserve: [] }),
      () => dealSeal(seed, 1, { tries: 0, reserve: [impossible] }),
    ])
      assert.throws(
        attempt,
        (error) => error instanceof UserError && error.status === 503,
      );
  }
});

void test('the check of a reserve finds a wrong board and one kept twice', () => {
  const [first, second] = SEAL_RESERVE[1];
  const again = turnedBoard(second, 3);
  const renamed: SealBoard = {
    ...again,
    sigils: again.sigils
      ?.map((each, i) => ({ ...each, sigil: `other ${i}` }))
      .reverse(),
    ...(again.shapes && {
      shapes: { ...again.shapes, list: again.shapes.list.toReversed() },
    }),
  };
  const bad: Record<RoomLevel, SealBoard[]> = {
    1: [first, second, renamed],
    2: [{ ...first, size: 5 }],
    3: [first],
    4: [SEAL_RESERVE[3][0]],
  };
  const found = reserveProblems('seal', bad);
  assert.equal(found.length, 4, found.join('\n'));
  assert.match(found[0], /1, board 3: it is like another/);
  assert.match(found[1], /2, board 1: it has no answer/);
  assert.match(found[2], /3, board 1: it is like another/);
  assert.match(found[3], /4, board 1: its effort is/);
});

void test('what dealing took says nothing about the board', () => {
  for (const { notes } of [dealSouls('notes', 2), dealSeal('notes', 2)]) {
    assert.deepEqual(Object.keys(notes), ['tries', 'refused', 'reserve']);
    for (const why of Object.keys(notes.refused))
      assert.match(why, /^[a-z ]+$/);
  }
});

void test('a seal does not tell its answer by how it is written', () => {
  for (const level of ROOM_LEVELS)
    for (const seed of seeds('written', 6)) {
      const { board } = dealSeal(seed, level);
      const { cells } = gridOf(board.mask);
      for (const sigil of board.sigils ?? [])
        assert.deepEqual(
          sigil.cells,
          cells.filter((cell) => sigil.cells.includes(cell)),
        );
      // Every shape is shown one way up, whichever way it lies in the answer.
      for (const shape of [
        ...(board.shapes?.list ?? []),
        ...(board.outlines ?? []).map((clue) => clue.shape),
      ])
        assert.equal(shape.join('/'), shapeText(shape));
      if (board.shapes)
        assert.deepEqual(board.shapes.list, inOrder(board.shapes.list));
    }
});

void test('effort is the same however a board is turned or renamed', () => {
  for (const { deal, effort } of [SOULS, SEAL])
    for (const [level, seed] of [
      [1, 'turned 0'],
      [2, 'turned 1'],
      [2, 'turned 2'],
      [3, 'turned 3'],
      [3, 'turned 6'],
    ] as const) {
      const { board } = deal(seed, level);
      const known = effort(board);
      for (let turn = 1; turn < 8; turn++) {
        const other = turnedBoard<RoomBoard>(board, turn);
        assert.deepEqual(effort(other), known);
        assert.equal(likeness(other).text, likeness(board).text);
      }
      // A list in another order is the same board too.
      const { shapes, ...rest } = board as SealBoard;
      for (let first = 1; first < (shapes?.list.length ?? 0); first++) {
        const list = shapes!.list;
        assert.deepEqual(
          effort({
            ...rest,
            shapes: {
              ...shapes!,
              list: [...list.slice(first), ...list.slice(0, first)],
            },
          }),
          known,
        );
      }
    }
});
