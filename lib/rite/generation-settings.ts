import { UserError } from '../http/response.ts';
import {
  LAB_SIZES,
  LAB_UNITS,
  NIGHT_LAB_SIZE,
  STORED_LAB_SIZES,
  labSizesText,
  storedLabSize,
  type LabGenerationOptions,
  type LabSize,
} from './lab.ts';
import {
  DIFFICULTIES,
  DIFFICULTY_LEVEL,
  ESCAPE_MOVES,
  LEVELS,
  difficultyOf,
  settingsLevel,
  type Level,
  type PuzzleDifficulty,
} from './levels.ts';
import type { BoardSize, Pattern } from './types.ts';

/** The Escape board a vigil gets, whatever its difficulty. */
export const NIGHT_RITE_BOARD_SIZE: BoardSize = 6;
export type GenerationProfile = {
  board: { minMoves: number; maxMoves: number; maxRemovedBlocks: number };
  lab: LabSize;
  grid: { candidateCount: number; targetRounds: number };
  ritual: { linkedRules: number; ruleDepth: number };
};
export type GenerationSettings = {
  version: 2;
  /** The level tables' vigils are as hard as. */
  nightLevel: Level;
  levels: Record<Level, GenerationProfile>;
};
/**
 * The shape before there were levels. Published revisions, workshop pages
 * left open and tables in play can still hold it.
 */
export type ThreeProfileSettings = {
  version: 1;
  nightDifficulty: PuzzleDifficulty;
  profiles: Record<PuzzleDifficulty, GenerationProfile>;
};
export type GenerationSnapshot = {
  revision: number;
  settings: GenerationSettings;
};
/** The settings a table keeps for its vigils. */
export type NightGeneration = {
  revision: number;
  settings: GenerationSettings | ThreeProfileSettings;
};
/** A vigil's boards go no further than level 6. */
export const NIGHT_LEVELS: readonly Level[] = LEVELS.filter(
  (level) => level <= DIFFICULTY_LEVEL.hard,
);
const SIMPLIFICATION: Partial<Record<Level, number>> = {
  1: 3,
  2: 3,
  3: 2,
  4: 1,
};
const REASONING: Record<
  PuzzleDifficulty,
  Pick<GenerationProfile, 'grid' | 'ritual'>
> = {
  easy: {
    grid: { candidateCount: 16, targetRounds: 1 },
    ritual: { linkedRules: 0, ruleDepth: 0 },
  },
  standard: {
    grid: { candidateCount: 24, targetRounds: 2 },
    ritual: { linkedRules: 1, ruleDepth: 2 },
  },
  hard: {
    grid: { candidateCount: 40, targetRounds: 4 },
    ritual: { linkedRules: 2, ruleDepth: 3 },
  },
};
const byLevel = <T>(make: (level: Level) => T) =>
  Object.fromEntries(LEVELS.map((level) => [level, make(level)])) as Record<
    Level,
    T
  >;
export const DEFAULT_GENERATION: GenerationSettings = {
  version: 2,
  nightLevel: 6,
  levels: byLevel((level) => ({
    board: {
      minMoves: ESCAPE_MOVES[level][0],
      maxMoves: ESCAPE_MOVES[level][1],
      maxRemovedBlocks: SIMPLIFICATION[level] ?? 0,
    },
    lab: { ...LAB_SIZES[level - 1] },
    ...structuredClone(REASONING[difficultyOf(level)]),
  })),
};
export type TuningField = {
  key: string;
  label: string;
  min: number;
  max: number;
  /** The value of a published revision that does not name this field. */
  absent?: number;
};
const ESCAPE_MAX_SLIDES = ESCAPE_MOVES[10][1];
const LAB_MAX_POURS = Math.max(...STORED_LAB_SIZES.map((s) => s.maxMoves));
export const TUNING_FIELDS: Record<Pattern, TuningField[]> = {
  board: [
    {
      key: 'minMoves',
      label: 'Minimum optimal slides',
      min: 1,
      max: ESCAPE_MAX_SLIDES,
    },
    {
      key: 'maxMoves',
      label: 'Maximum optimal slides',
      min: 1,
      max: ESCAPE_MAX_SLIDES,
    },
    {
      key: 'maxRemovedBlocks',
      label: 'Night Rite layout simplification',
      min: 0,
      max: 3,
    },
  ],
  lab: [
    {
      key: 'minMoves',
      label: 'Minimum optimal pours',
      min: 1,
      max: LAB_MAX_POURS,
    },
    {
      key: 'maxMoves',
      label: 'Maximum optimal pours',
      min: 1,
      max: LAB_MAX_POURS,
    },
    { key: 'colors', label: 'Liquids', min: 3, max: 10 },
    {
      key: 'units',
      label: 'Units per vial',
      min: 3,
      max: 6,
      absent: LAB_UNITS,
    },
  ],
  grid: [
    { key: 'candidateCount', label: 'Candidate clue sets', min: 8, max: 64 },
    { key: 'targetRounds', label: 'Target deduction rounds', min: 1, max: 8 },
  ],
  ritual: [
    { key: 'linkedRules', label: 'Linked controls', min: 0, max: 2 },
    { key: 'ruleDepth', label: 'Ordered rule steps', min: 0, max: 6 },
  ],
};
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new UserError('Choose valid generation settings.');
  return value as Record<string, unknown>;
}
/** Refuses a laboratory that no stored board can supply. */
function checkLab(name: string, lab: LabSize) {
  const size = storedLabSize(lab.colors, lab.units);
  if (!size)
    throw new UserError(
      `${name}: no stored laboratory has ${lab.colors} liquids of ${lab.units} units. Choose ${labSizesText()}.`,
    );
  if (lab.maxMoves > size.maxMoves)
    throw new UserError(
      `${name}: ${lab.colors} liquids of ${lab.units} units support at most ${size.maxMoves} optimal pours. Lower the pour range or choose a larger laboratory.`,
    );
}
/** One level's settings, each value checked on its own. */
function generationProfile(raw: unknown, name: string): GenerationProfile {
  const profile = record(raw);
  const result = structuredClone(DEFAULT_GENERATION.levels[1]);
  for (const pattern of Object.keys(TUNING_FIELDS) as Pattern[]) {
    const values = record(profile[pattern]);
    for (const field of TUNING_FIELDS[pattern]) {
      const n =
        values[field.key] === undefined ? field.absent : values[field.key];
      if (
        typeof n !== 'number' ||
        !Number.isInteger(n) ||
        n < field.min ||
        n > field.max
      )
        throw new UserError(
          `${name}: ${field.label} must be between ${field.min} and ${field.max}.`,
        );
      (result[pattern] as Record<string, number>)[field.key] = n;
    }
  }
  for (const kind of ['board', 'lab'] as const)
    if (result[kind].minMoves > result[kind].maxMoves)
      throw new UserError(
        `${name}: minimum ${kind} moves must not exceed maximum moves.`,
      );
  checkLab(name, result.lab);
  if (result.ritual.linkedRules > Math.max(0, result.ritual.ruleDepth - 1))
    throw new UserError(
      `${name}: linked controls need an earlier rule step; increase ordered rule steps.`,
    );
  return result;
}
/** Refuses a level that would be easier than the one before it. */
function checkProgression(
  previous: GenerationProfile,
  next: GenerationProfile,
) {
  if (next.board.minMoves <= previous.board.maxMoves)
    throw new UserError('Escape move ranges must rise without overlapping.');
  if (
    next.lab.minMoves <= previous.lab.minMoves ||
    next.lab.maxMoves <= previous.lab.maxMoves
  )
    throw new UserError(
      'Each laboratory level must start and end at more pours than the level before it.',
    );
  if (
    next.grid.targetRounds < previous.grid.targetRounds ||
    next.ritual.linkedRules < previous.ritual.linkedRules ||
    next.ritual.ruleDepth < previous.ritual.ruleDepth ||
    next.lab.colors * next.lab.units < previous.lab.colors * previous.lab.units
  )
    throw new UserError(
      'Reasoning complexity and total liquid (liquids times units per vial) must not decrease at higher levels.',
    );
}
/** Easy, Standard and Hard become levels 2, 4 and 6; the rest are defaults. */
function fromThreeProfiles(raw: Record<string, unknown>): GenerationSettings {
  const profiles = record(raw.profiles);
  const result = structuredClone(DEFAULT_GENERATION);
  for (const name of DIFFICULTIES)
    result.levels[DIFFICULTY_LEVEL[name]] = generationProfile(
      profiles[name],
      name,
    );
  const night = raw.nightDifficulty as PuzzleDifficulty;
  if (!DIFFICULTIES.includes(night))
    throw new UserError('Choose a Night Rite level from 1 to 6.');
  result.nightLevel = DIFFICULTY_LEVEL[night];
  return result;
}
export function generationSettings(value: unknown): GenerationSettings {
  const raw = record(value);
  if (raw.version === 1) return fromThreeProfiles(raw);
  if (raw.version !== 2)
    throw new UserError('Unsupported generation settings version.');
  if (!NIGHT_LEVELS.includes(raw.nightLevel as Level))
    throw new UserError('Choose a Night Rite level from 1 to 6.');
  const levels = record(raw.levels);
  return {
    version: 2,
    nightLevel: raw.nightLevel as Level,
    levels: byLevel((level) =>
      generationProfile(levels[level], `Level ${level}`),
    ),
  };
}
/** What publishing asks beyond valid settings: levels that get harder. */
export function checkLevelsRise({ levels }: GenerationSettings) {
  for (const level of LEVELS.slice(1))
    checkProgression(
      levelProfile(levels, (level - 1) as Level),
      levelProfile(levels, level),
    );
}
/** A level's settings, each puzzle's from the level that has its own. */
export function levelProfile(
  levels: GenerationSettings['levels'],
  level: Level,
): GenerationProfile {
  const own = (pattern: Pattern) => levels[settingsLevel(pattern, level)];
  return {
    board: own('board').board,
    lab: own('lab').lab,
    grid: own('grid').grid,
    ritual: own('ritual').ritual,
  };
}
/** What a table's vigils are made from, whichever shape its settings have. */
export function nightProfile(generation: NightGeneration | undefined) {
  const settings = generation?.settings;
  if (!settings) return undefined;
  if (settings.version === 1)
    return {
      ...settings.profiles[settings.nightDifficulty],
      difficulty: settings.nightDifficulty,
    };
  return {
    ...levelProfile(settings.levels, settings.nightLevel),
    difficulty: difficultyOf(settings.nightLevel),
  };
}
/**
 * The laboratory a table's vigil gets: always the one size its board, turns
 * and vials are laid out for. The night difficulty sets only the pour range,
 * held to what that size can reach.
 */
export function nightLabOptions(
  profile?: Pick<GenerationProfile, 'lab'>,
): LabGenerationOptions {
  const { colors, units, minMoves, maxMoves } = NIGHT_LAB_SIZE;
  return {
    colors,
    units,
    minMoves: Math.min(profile?.lab.minMoves ?? minMoves, maxMoves),
    maxMoves: Math.min(profile?.lab.maxMoves ?? maxMoves, maxMoves),
  };
}
