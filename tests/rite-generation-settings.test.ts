import test from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import {
  DEFAULT_GENERATION,
  DIFFICULTIES,
  generationSettings,
  movementOptions,
  nightLabOptions,
  puzzleDifficulty,
} from '../lib/rite/generation-settings.ts';
import { createPuzzle, puzzleRequest } from '../lib/rite/puzzle.ts';
import { boardSolved } from '../lib/rite/board.ts';
import { PATTERNS, type Pattern } from '../lib/rite/types.ts';
import {
  LAB_SIZES,
  STORED_LAB_SIZES,
  labSolved,
  pour,
  solveLab,
} from '../lib/rite/lab.ts';
import {
  beginRiteNight,
  configureRite,
  riteAction,
  tickRite,
} from '../lib/rite/engine.ts';
import { DEFAULT_CONFIG } from '../lib/rite/types.ts';
import { newGame, newPlayer } from '../lib/game/types.ts';
import { solveGrid } from '../lib/rite/grid.ts';
import { decodeRitual } from '../lib/rite/ritual.ts';

void test('generation settings validate and detach every published profile from caller and defaults', () => {
  const draft = structuredClone(DEFAULT_GENERATION);
  draft.nightDifficulty = 'standard';
  draft.profiles.hard.ritual.ruleDepth = 6;
  const settings = generationSettings({ ...draft, secret: 'discard me' });
  assert.deepEqual(settings, draft);
  draft.profiles.easy.grid.candidateCount = 64;
  settings.profiles.standard.grid.candidateCount = 8;
  assert.equal(settings.profiles.easy.grid.candidateCount, 16);
  assert.equal(DEFAULT_GENERATION.profiles.standard.grid.candidateCount, 24);
  const movement = movementOptions(settings.profiles.easy, 'board');
  movement.minMoves = 1;
  assert.equal(settings.profiles.easy.board.minMoves, 5);
  assert.equal(Object.hasOwn(settings, 'secret'), false);
});

void test('generation settings reject malformed values, unsupported budgets and inconsistent progression', () => {
  for (const value of [
    null,
    [],
    '',
    1,
    {},
    { ...DEFAULT_GENERATION, version: 2 },
    { ...DEFAULT_GENERATION, profiles: {} },
  ])
    assert.throws(() => generationSettings(value));
  for (const value of [NaN, Infinity, -Infinity, 8.5, '16', 7, 65, undefined]) {
    const draft = structuredClone(DEFAULT_GENERATION);
    (
      draft.profiles.easy.grid as unknown as Record<string, unknown>
    ).candidateCount = value;
    assert.throws(() => generationSettings(draft), /Candidate clue sets/);
  }
  for (const change of [
    (draft: typeof DEFAULT_GENERATION) => {
      draft.profiles.easy.board.minMoves = 10;
    },
    (draft: typeof DEFAULT_GENERATION) => {
      draft.profiles.standard.board.minMoves = 9;
    },
    (draft: typeof DEFAULT_GENERATION) => {
      draft.profiles.easy.lab.colors = 5;
    },
    (draft: typeof DEFAULT_GENERATION) => {
      draft.profiles.easy.lab.maxMoves = 11;
    },
    (draft: typeof DEFAULT_GENERATION) => {
      draft.profiles.standard.ritual.ruleDepth = 1;
    },
    (draft: typeof DEFAULT_GENERATION) => {
      draft.profiles.hard.grid.targetRounds = 1;
    },
    (draft: typeof DEFAULT_GENERATION) => {
      draft.profiles.hard.ritual.linkedRules = 0;
    },
  ]) {
    const draft = structuredClone(DEFAULT_GENERATION);
    change(draft);
    assert.throws(() => generationSettings(draft));
  }
  assert.throws(() => puzzleDifficulty('expert'), /easy, standard, or hard/);
});

// Published settings that name no vial size: 4, 7 and 10 liquids.
function unsizedSettings() {
  const settings = structuredClone(DEFAULT_GENERATION);
  const lab = {
    easy: { minMoves: 5, maxMoves: 9, colors: 4 },
    standard: { minMoves: 14, maxMoves: 20, colors: 7 },
    hard: { minMoves: 28, maxMoves: 32, colors: 10 },
  };
  for (const level of DIFFICULTIES)
    (settings.profiles[level] as { lab: object }).lab = lab[level];
  return settings;
}

void test('settings without a vial size load as four units, keep their values and deal every difficulty', () => {
  const settings = generationSettings(
    JSON.parse(JSON.stringify(unsizedSettings())),
  );
  assert.deepEqual(
    DIFFICULTIES.map((level) => settings.profiles[level].lab),
    [
      { minMoves: 5, maxMoves: 9, colors: 4, units: 4 },
      { minMoves: 14, maxMoves: 20, colors: 7, units: 4 },
      { minMoves: 28, maxMoves: 32, colors: 10, units: 4 },
    ],
  );
  for (const difficulty of DIFFICULTIES)
    for (let seed = 0; seed < 6; seed++) {
      const { lab } = createPuzzle(
        { pattern: 'lab', difficulty, seed: `replay-${seed}` },
        { revision: 3, settings },
      );
      const { colors, minMoves, maxMoves } = settings.profiles[difficulty].lab;
      assert.ok(lab!.par >= minMoves && lab!.par <= maxMoves);
      assert.equal(lab!.vials.length, colors + 2);
      assert.ok(lab!.vials.every((vial) => vial.units === undefined));
      assert.equal(solveLab(lab!.vials, 200000)?.length, lab!.par);
    }
});

void test('Easy, Standard and Hard laboratories are the second, fourth and sixth sizes', () => {
  assert.deepEqual(
    DIFFICULTIES.map((level) => DEFAULT_GENERATION.profiles[level].lab),
    [LAB_SIZES[1], LAB_SIZES[3], LAB_SIZES[5]],
  );
  const { lab } = createPuzzle(
    { pattern: 'lab', difficulty: 'easy', seed: 'small' },
    { revision: 0, settings: DEFAULT_GENERATION },
  );
  assert.equal(lab!.vials.length, 6);
  assert.ok(lab!.vials.every((vial) => vial.units === 3));
});

void test('laboratory settings accept every stored size and explain a refusal', () => {
  const withLab = (level: 'easy' | 'hard', lab: object) => {
    const draft = structuredClone(DEFAULT_GENERATION);
    if (level === 'hard') {
      // Leave room below, so only the size itself is judged.
      draft.profiles.easy.lab = { ...LAB_SIZES[0], minMoves: 1, maxMoves: 1 };
      draft.profiles.standard.lab = {
        ...LAB_SIZES[0],
        minMoves: 2,
        maxMoves: 2,
      };
    }
    Object.assign(draft.profiles[level].lab, lab);
    return () => generationSettings(draft).profiles[level].lab;
  };
  for (const size of STORED_LAB_SIZES)
    assert.deepEqual(withLab('hard', size)(), size);
  assert.throws(
    withLab('easy', { colors: 5, units: 4 }),
    /easy: no stored laboratory has 5 liquids of 4 units\. Choose 3 or 4 liquids of 3 units; 4, 6, 7, 8 or 10 liquids of 4 units; 9 or 10 liquids of 5 units; 9 or 10 liquids of 6 units\./,
  );
  assert.throws(
    withLab('easy', { maxMoves: 11 }),
    /easy: 4 liquids of 3 units support at most 10 optimal pours/,
  );
  assert.throws(withLab('easy', { units: 7 }), /Units per vial/);
  assert.throws(withLab('easy', { units: null }), /Units per vial/);
  assert.throws(withLab('easy', { colors: 2 }), /Liquids must be between/);
});

void test('a harder laboratory may have fewer liquids but never less liquid in all', () => {
  const draft = structuredClone(DEFAULT_GENERATION);
  draft.profiles.standard.lab = {
    ...LAB_SIZES[7],
    minMoves: 37,
    maxMoves: 39,
  };
  draft.profiles.hard.lab = { ...LAB_SIZES[8] };
  assert.equal(generationSettings(draft).profiles.hard.lab.colors, 9);
  draft.profiles.standard.lab = { ...LAB_SIZES[5], minMoves: 11, maxMoves: 12 };
  draft.profiles.hard.lab = { ...LAB_SIZES[3] };
  assert.throws(() => generationSettings(draft), /total liquid/);
});

function labTable(settings = structuredClone(DEFAULT_GENERATION)) {
  const g = newGame('LABS', 'Host');
  g.players = Array.from({ length: 6 }, (_, i) => ({
    ...newPlayer(`Player ${i}`, i + 1),
    id: `p${i}`,
  }));
  configureRite(g, {
    action: 'configureRite',
    config: { ...DEFAULT_CONFIG, enabled: true, patterns: ['lab'] },
    redeal: true,
  });
  g.rite!.generation = { revision: 1, settings };
  return g;
}
const labsOf = (g: ReturnType<typeof labTable>) =>
  Object.values(g.rite!.prepared ?? {}).map((state) => {
    assert.equal(state.type, 'lab');
    return state as Extract<typeof state, { type: 'lab' }>;
  });

void test('a vigil always gets twelve vials of four units, whatever the night difficulty or its size', () => {
  const large = structuredClone(DEFAULT_GENERATION);
  large.profiles.hard.lab = { ...LAB_SIZES[9] };
  for (const settings of [DEFAULT_GENERATION, unsizedSettings(), large])
    for (const nightDifficulty of DIFFICULTIES) {
      const g = labTable({ ...structuredClone(settings), nightDifficulty });
      assert.equal(tickRite(g, 1), true);
      const labs = labsOf(g);
      assert.ok(labs.length > 0);
      const { minMoves, maxMoves } = settings.profiles[nightDifficulty].lab;
      for (const lab of labs) {
        assert.equal(lab.vials.length, 12);
        assert.ok(lab.vials.every((vial) => !Object.hasOwn(vial, 'units')));
        assert.equal(lab.vials.flatMap((vial) => vial.layers).length, 40);
        assert.ok(lab.par >= Math.min(minMoves, 35));
        assert.ok(lab.par <= Math.min(maxMoves, 35));
        assert.equal(solveLab(lab.vials, 200000)?.length, lab.par);
      }
    }
  assert.deepEqual(nightLabOptions(), LAB_SIZES[5]);
});

void test('a saved table without vial sizes opens its own boards and can be played to the end', () => {
  const g = labTable(unsizedSettings());
  tickRite(g, 1);
  // The saved game is JSON, so the boards must survive it untouched.
  const saved = JSON.parse(JSON.stringify(g)) as typeof g;
  const boards = structuredClone(saved.rite!.prepared);
  assert.equal(tickRite(saved, 2), false);
  assert.deepEqual(saved.rite!.prepared, boards);
  saved.phase = 'night';
  saved.night = saved.rite!.config.opensNight;
  beginRiteNight(saved, 3);
  const { state } = saved.rite!.squads[0];
  assert.ok(state.type === 'lab');
  assert.ok(
    labsOf(saved).some((lab) => isDeepStrictEqual(lab.vials, state.vials)),
  );
  let vials = state.vials;
  for (const move of solveLab(vials, 200000)!) {
    vials = pour(vials, move)!;
    const turn = state.turn!;
    riteAction(
      saved,
      { id: turn.order[turn.cursor], host: false },
      {
        action: 'riteLabPour',
        epoch: saved.rite!.epoch,
        night: saved.night,
        turn: turn.token,
        ...move,
      },
      4,
    );
    assert.deepEqual(state.vials, vials);
  }
  assert.ok(labSolved(state.vials));
  assert.equal(state.solved, true);
});

void test('practice requests allowlist inputs, normalize seeds and enforce finite generation inputs', () => {
  assert.deepEqual(
    puzzleRequest({
      pattern: 'grid',
      difficulty: 'easy',
      seed: '  share-me  ',
      revision: 0,
      table: 'LIVE',
      player: 'secret',
      solution: [],
    }),
    {
      pattern: 'grid',
      difficulty: 'easy',
      seed: 'share-me',
      revision: 0,
    },
  );
  assert.equal(
    puzzleRequest({
      pattern: 'ritual',
      difficulty: 'hard',
      seed: 'a'.repeat(80),
    }).seed.length,
    80,
  );
  const valid = { pattern: 'grid', difficulty: 'easy', seed: 'seed' };
  for (const value of [null, [], '', 1])
    assert.throws(() => puzzleRequest(value));
  for (const pattern of ['constructor', '__proto__', 'toString', '', 1, null])
    assert.throws(() => puzzleRequest({ ...valid, pattern }), /valid puzzle/);
  for (const seed of [
    '',
    '   ',
    'a'.repeat(81),
    'line\nbreak',
    'null\0byte',
    1,
  ])
    assert.throws(
      () => puzzleRequest({ ...valid, seed }),
      /printable characters/,
    );
  for (const revision of [
    -1,
    1.1,
    Infinity,
    NaN,
    Number.MAX_SAFE_INTEGER + 1,
    '0',
  ])
    assert.throws(() => puzzleRequest({ ...valid, revision }), /revision/);
  assert.throws(
    () => puzzleRequest({ ...valid, difficulty: 'admin' }),
    /difficulty/,
  );
});

void test('every standalone profile creates a deterministic independently solvable puzzle with pinned revision', () => {
  const snapshot = {
    revision: 17,
    settings: generationSettings(DEFAULT_GENERATION),
  };
  const before = structuredClone(snapshot);
  for (const difficulty of DIFFICULTIES)
    for (const pattern of Object.keys(PATTERNS) as Pattern[]) {
      const request = puzzleRequest({
        pattern,
        difficulty,
        seed: 'catalogue-test',
        revision: 17,
      });
      const puzzle = createPuzzle(request, snapshot);
      assert.deepEqual(puzzle, createPuzzle(request, snapshot));
      assert.equal(puzzle.revision, 17);
      assert.equal(puzzle.pattern, pattern);
      assert.equal(puzzle.difficulty, difficulty);
      assert.deepEqual(
        Object.keys(puzzle).sort(),
        ['pattern', 'difficulty', 'seed', 'revision', pattern].sort(),
      );
      const profile = snapshot.settings.profiles[difficulty];
      if (puzzle.board) {
        assert.ok(
          puzzle.board.par >= profile.board.minMoves &&
            puzzle.board.par <= profile.board.maxMoves,
        );
        assert.ok(puzzle.board.blocks.length > 1);
        assert.equal(puzzle.board.size, difficulty === 'easy' ? 5 : 6);
      }
      if (puzzle.lab) {
        assert.ok(
          puzzle.lab.par >= profile.lab.minMoves &&
            puzzle.lab.par <= profile.lab.maxMoves,
        );
        assert.equal(
          new Set(puzzle.lab.vials.flatMap((vial) => vial.layers)).size,
          profile.lab.colors,
        );
      }
      if (puzzle.grid) {
        assert.deepEqual(solveGrid(puzzle.grid.clues), [puzzle.grid.solution]);
        assert.equal(puzzle.grid.clues.length, 12);
        assert.ok(puzzle.grid.clues.every((clue) => !clue.forged));
      }
      if (puzzle.ritual) {
        const decoded = decodeRitual(
          puzzle.ritual.book,
          puzzle.ritual.omens,
          puzzle.ritual.rules,
        );
        assert.ok(decoded);
        const byControl = (altar: typeof decoded) =>
          [...altar].sort((a, b) => a.control.localeCompare(b.control));
        assert.deepEqual(byControl(decoded), byControl(puzzle.ritual.target));
        assert.equal(
          puzzle.ritual.rules?.length ?? 0,
          profile.ritual.ruleDepth,
        );
        assert.equal(
          puzzle.ritual.rules?.filter((rule) => rule.kind === 'link').length ??
            0,
          profile.ritual.linkedRules,
        );
      }
    }
  assert.deepEqual(snapshot, before);
});

void test('saved tuning keeps every level playable, even one that asks for more moves than its boards have', () => {
  const deep = structuredClone(DEFAULT_GENERATION);
  deep.profiles.easy.board = {
    minMoves: 28,
    maxMoves: 29,
    maxRemovedBlocks: 3,
  };
  deep.profiles.standard.board = {
    minMoves: 30,
    maxMoves: 31,
    maxRemovedBlocks: 0,
  };
  deep.profiles.hard.board = {
    minMoves: 32,
    maxMoves: 32,
    maxRemovedBlocks: 0,
  };
  const snapshot = { revision: 3, settings: generationSettings(deep) };
  for (const difficulty of DIFFICULTIES) {
    const { board } = createPuzzle(
      puzzleRequest({ pattern: 'board', difficulty, seed: 'deep' }),
      snapshot,
    );
    assert.ok(board && board.par > 9);
    assert.equal(boardSolved(board.blocks), false);
  }
});

void test('a replay link opens a playable Escape board on its level’s size', () => {
  const link = new URLSearchParams(
    'pattern=board&difficulty=easy&seed=moonlit-lane&revision=0',
  );
  const { board } = createPuzzle(
    puzzleRequest({
      pattern: link.get('pattern'),
      difficulty: link.get('difficulty'),
      seed: link.get('seed'),
      revision: Number(link.get('revision')),
    }),
    { revision: 0, settings: DEFAULT_GENERATION },
  );
  assert.ok(board && board.par >= 5 && board.par <= 9);
  assert.equal(board.size, 5);
  assert.equal(boardSolved(board.blocks), false);
});
