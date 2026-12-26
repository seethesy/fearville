import test from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import {
  DEFAULT_GENERATION,
  checkLevelsRise,
  levelProfile,
  generationSettings,
  nightLabOptions,
  nightProfile,
  type GenerationSettings,
  type NightGeneration,
  type ThreeProfileSettings,
} from '../lib/rite/generation-settings.ts';
import {
  DIFFICULTIES,
  DIFFICULTY_LEVEL,
  LEVELS,
  requestedLevel,
  type Level,
} from '../lib/rite/levels.ts';
import { offeredLevels } from '../lib/rite/bank.ts';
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

void test('generation settings validate and detach every published level from caller and defaults', () => {
  const draft = structuredClone(DEFAULT_GENERATION);
  draft.nightLevel = 4;
  draft.levels[6].ritual.ruleDepth = 6;
  const settings = generationSettings({ ...draft, secret: 'discard me' });
  assert.deepEqual(settings, draft);
  draft.levels[2].grid.candidateCount = 64;
  settings.levels[4].grid.candidateCount = 8;
  assert.equal(settings.levels[2].grid.candidateCount, 16);
  assert.equal(DEFAULT_GENERATION.levels[4].grid.candidateCount, 24);
  assert.equal(Object.hasOwn(settings, 'secret'), false);
  // What the workshop publishes comes back as it went in.
  assert.deepEqual(
    generationSettings(JSON.parse(JSON.stringify(DEFAULT_GENERATION))),
    DEFAULT_GENERATION,
  );
});

void test('generation settings reject malformed values and unsupported budgets', () => {
  for (const value of [
    null,
    [],
    '',
    1,
    {},
    { ...DEFAULT_GENERATION, version: 3 },
    { ...DEFAULT_GENERATION, levels: {} },
    { ...DEFAULT_GENERATION, nightLevel: 7 },
    { ...DEFAULT_GENERATION, nightLevel: '6' },
    { version: 1, nightDifficulty: 'hard', profiles: {} },
  ])
    assert.throws(() => generationSettings(value));
  for (const value of [NaN, Infinity, -Infinity, 8.5, '16', 7, 65, undefined]) {
    const draft = structuredClone(DEFAULT_GENERATION);
    (
      draft.levels[2].grid as unknown as Record<string, unknown>
    ).candidateCount = value;
    assert.throws(
      () => generationSettings(draft),
      /Level 2: Candidate clue sets/,
    );
  }
  for (const change of [
    (draft: GenerationSettings) => {
      draft.levels[2].board.minMoves = 10;
    },
    (draft: GenerationSettings) => {
      draft.levels[2].lab.colors = 5;
    },
    (draft: GenerationSettings) => {
      draft.levels[2].lab.maxMoves = 11;
    },
    (draft: GenerationSettings) => {
      draft.levels[10].board.maxMoves = 61;
    },
    (draft: GenerationSettings) => {
      draft.levels[4].ritual.ruleDepth = 1;
    },
  ]) {
    const draft = structuredClone(DEFAULT_GENERATION);
    change(draft);
    assert.throws(() => generationSettings(draft));
  }
});

void test('published levels must get harder from each to the next', () => {
  checkLevelsRise(DEFAULT_GENERATION);
  for (const [change, reason] of [
    [(d) => (d.levels[4].board.minMoves = 13), /without overlapping/],
    [(d) => (d.levels[5].lab.minMoves = 14), /more pours/],
    [(d) => (d.levels[9].lab.maxMoves = 43), /more pours/],
    [(d) => (d.levels[6].grid.targetRounds = 1), /must not decrease/],
    [(d) => (d.levels[6].ritual.linkedRules = 0), /must not decrease/],
    [
      (d) => {
        // A size with fewer liquids is fine; less liquid in all is not.
        d.levels[6].lab = { ...LAB_SIZES[3], minMoves: 15, maxMoves: 19 };
        d.levels[5].lab = { ...LAB_SIZES[5], minMoves: 14, maxMoves: 18 };
        d.levels[4].lab = { ...LAB_SIZES[2], minMoves: 10, maxMoves: 13 };
        d.levels[3].lab = { ...LAB_SIZES[2], minMoves: 9, maxMoves: 12 };
      },
      /total liquid/,
    ],
  ] as [(d: GenerationSettings) => void, RegExp][]) {
    const draft = structuredClone(DEFAULT_GENERATION);
    change(draft);
    assert.throws(() => checkLevelsRise(draft), reason);
  }
  // Levels 3 and 5 hold no reasoning settings of their own, so whatever is
  // stored there is no fault.
  const draft = structuredClone(DEFAULT_GENERATION);
  draft.levels[3].grid.targetRounds = 8;
  checkLevelsRise(draft);
});

// Settings from before there were levels, which also name no vial size.
function threeProfiles(): ThreeProfileSettings {
  const lab = {
    easy: { minMoves: 5, maxMoves: 9, colors: 4 },
    standard: { minMoves: 14, maxMoves: 20, colors: 7 },
    hard: { minMoves: 28, maxMoves: 32, colors: 10 },
  };
  return {
    version: 1,
    nightDifficulty: 'hard',
    profiles: Object.fromEntries(
      DIFFICULTIES.map((name) => [
        name,
        {
          ...structuredClone(DEFAULT_GENERATION.levels[DIFFICULTY_LEVEL[name]]),
          lab: lab[name],
        },
      ]),
    ) as unknown as ThreeProfileSettings['profiles'],
  };
}

void test('a revision from before there were levels loads as levels 2, 4 and 6 and deals every level', () => {
  const old = threeProfiles();
  old.nightDifficulty = 'standard';
  old.profiles.standard.board = {
    minMoves: 15,
    maxMoves: 18,
    maxRemovedBlocks: 1,
  };
  old.profiles.easy.grid = { candidateCount: 9, targetRounds: 2 };
  const settings = generationSettings(JSON.parse(JSON.stringify(old)));
  assert.equal(settings.version, 2);
  assert.equal(settings.nightLevel, 4);
  assert.deepEqual(settings.levels[4].board, old.profiles.standard.board);
  assert.deepEqual(settings.levels[2].grid, old.profiles.easy.grid);
  assert.deepEqual(
    ([2, 4, 6] as const).map((level) => settings.levels[level].lab),
    [
      { minMoves: 5, maxMoves: 9, colors: 4, units: 4 },
      { minMoves: 14, maxMoves: 20, colors: 7, units: 4 },
      { minMoves: 28, maxMoves: 32, colors: 10, units: 4 },
    ],
  );
  assert.deepEqual(settings.levels[9], DEFAULT_GENERATION.levels[9]);
  for (const level of LEVELS)
    for (let seed = 0; seed < 6; seed++) {
      const at = { level, seed: `replay-${seed}` };
      const { lab } = createPuzzle(
        { pattern: 'lab', ...at },
        { revision: 3, settings },
      );
      const { board } = createPuzzle(
        { pattern: 'board', ...at },
        { revision: 3, settings },
      );
      const profile = settings.levels[level];
      assert.ok(board!.par >= profile.board.minMoves);
      assert.ok(board!.par <= profile.board.maxMoves);
      const { colors, minMoves, maxMoves } = profile.lab;
      assert.ok(lab!.par >= minMoves && lab!.par <= maxMoves);
      assert.equal(lab!.vials.length, colors + 2);
      if (!seed) assert.equal(solveLab(lab!.vials, 200000)?.length, lab!.par);
    }
});

void test('laboratory settings accept every stored size and explain a refusal', () => {
  const withLab = (lab: object) => {
    const draft = structuredClone(DEFAULT_GENERATION);
    Object.assign(draft.levels[2].lab, lab);
    return () => generationSettings(draft).levels[2].lab;
  };
  assert.deepEqual(
    LEVELS.map((level) => DEFAULT_GENERATION.levels[level].lab),
    LAB_SIZES,
  );
  for (const size of STORED_LAB_SIZES) assert.deepEqual(withLab(size)(), size);
  assert.throws(
    withLab({ colors: 5, units: 4 }),
    /Level 2: no stored laboratory has 5 liquids of 4 units\. Choose 3 or 4 liquids of 3 units; 4, 6, 7, 8 or 10 liquids of 4 units; 9 or 10 liquids of 5 units; 9 or 10 liquids of 6 units\./,
  );
  assert.throws(
    withLab({ maxMoves: 11 }),
    /Level 2: 4 liquids of 3 units support at most 10 optimal pours/,
  );
  assert.throws(withLab({ units: 7 }), /Units per vial/);
  assert.throws(withLab({ units: null }), /Units per vial/);
  assert.throws(withLab({ colors: 2 }), /Liquids must be between/);
});

function labTable(
  settings: NightGeneration['settings'] = structuredClone(DEFAULT_GENERATION),
) {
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

void test('a vigil always gets twelve vials of four units, whatever the night level or its size', () => {
  const large = structuredClone(DEFAULT_GENERATION);
  large.levels[6].lab = { ...LAB_SIZES[9] };
  const tables: NightGeneration['settings'][] = [
    ...([2, 4, 6] as const).flatMap((nightLevel) => [
      { ...structuredClone(DEFAULT_GENERATION), nightLevel },
      { ...structuredClone(large), nightLevel },
    ]),
    ...DIFFICULTIES.map((nightDifficulty) => ({
      ...threeProfiles(),
      nightDifficulty,
    })),
  ];
  for (const settings of tables) {
    const g = labTable(settings);
    assert.equal(tickRite(g, 1), true);
    const labs = labsOf(g);
    assert.ok(labs.length > 0);
    const { minMoves, maxMoves } = nightProfile(g.rite!.generation)!.lab;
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

void test('a saved table with the older three-profile settings opens its own boards and can be played to the end', () => {
  const g = labTable(threeProfiles());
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
      level: 2,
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
  // An old link's names are levels 2, 4 and 6; a level wins over a name.
  assert.deepEqual(
    DIFFICULTIES.map((difficulty) => requestedLevel({ difficulty })),
    [2, 4, 6],
  );
  assert.equal(puzzleRequest({ ...valid, level: 9 }).level, 9);
  for (const level of [0, 11, 2.5, '3', null, NaN])
    assert.throws(
      () => puzzleRequest({ ...valid, level }),
      /level from 1 to 10/,
    );
  for (const difficulty of ['admin', undefined])
    assert.throws(
      () => puzzleRequest({ ...valid, difficulty }),
      /level from 1 to 10/,
    );
});

void test('every standalone profile creates a deterministic independently solvable puzzle with pinned revision', () => {
  const snapshot = {
    revision: 17,
    settings: generationSettings(DEFAULT_GENERATION),
  };
  const before = structuredClone(snapshot);
  for (const pattern of Object.keys(PATTERNS) as Pattern[])
    for (const level of offeredLevels(pattern)) {
      const request = puzzleRequest({
        pattern,
        level,
        seed: 'catalogue-test',
        revision: 17,
      });
      const puzzle = createPuzzle(request, snapshot);
      assert.deepEqual(puzzle, createPuzzle(request, snapshot));
      assert.equal(puzzle.revision, 17);
      assert.equal(puzzle.pattern, pattern);
      assert.equal(puzzle.level, level);
      assert.deepEqual(
        Object.keys(puzzle).sort(),
        ['pattern', 'level', 'difficulty', 'seed', 'revision', pattern].sort(),
      );
      const profile = levelProfile(snapshot.settings.levels, level);
      if (puzzle.board) {
        assert.ok(
          puzzle.board.par >= profile.board.minMoves &&
            puzzle.board.par <= profile.board.maxMoves,
        );
        assert.ok(puzzle.board.blocks.length > 1);
        assert.equal(puzzle.board.size, level < 3 ? 5 : level < 7 ? 6 : 7);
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

void test('tuning that asks for more moves than a level’s boards have still deals every level', () => {
  const deep = structuredClone(DEFAULT_GENERATION);
  for (const level of LEVELS)
    deep.levels[level].board = {
      minMoves: 50 + level,
      maxMoves: 50 + level,
      maxRemovedBlocks: 0,
    };
  const snapshot = { revision: 3, settings: generationSettings(deep) };
  for (const level of LEVELS) {
    const { board } = createPuzzle(
      puzzleRequest({ pattern: 'board', level, seed: 'deep' }),
      snapshot,
    );
    assert.ok(board && board.par > 7);
    assert.equal(boardSolved(board.blocks), false);
  }
});

void test('a level a puzzle does not have is refused in words for a player', () => {
  for (const pattern of ['grid', 'ritual'] as const)
    for (const level of [7, 10] as Level[])
      assert.throws(
        () =>
          createPuzzle(
            { pattern, level, seed: 'high' },
            { revision: 0, settings: DEFAULT_GENERATION },
          ),
        new RegExp(
          `${PATTERNS[pattern]} has no level ${level} yet\\. Choose a level from 1 to 6\\.`,
        ),
      );
});

void test('old replay links open a playable puzzle at levels 2, 4 and 6', () => {
  for (const difficulty of DIFFICULTIES)
    for (const pattern of Object.keys(PATTERNS)) {
      const link = new URLSearchParams(
        `pattern=${pattern}&difficulty=${difficulty}&seed=moonlit-lane&revision=0`,
      );
      const puzzle = createPuzzle(
        puzzleRequest({
          pattern: link.get('pattern'),
          difficulty: link.get('difficulty'),
          seed: link.get('seed'),
          revision: Number(link.get('revision')),
        }),
        { revision: 0, settings: DEFAULT_GENERATION },
      );
      assert.equal(puzzle.level, DIFFICULTY_LEVEL[difficulty]);
      assert.equal(puzzle.difficulty, difficulty);
      if (puzzle.board) assert.equal(boardSolved(puzzle.board.blocks), false);
    }
});
