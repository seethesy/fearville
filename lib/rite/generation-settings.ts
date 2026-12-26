import { UserError } from '../http/response.ts';
import type { BoardGenerationOptions } from './board.ts';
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
import type { BoardSize, Pattern } from './types.ts';

export const DIFFICULTIES = ['easy', 'standard', 'hard'] as const;
export type PuzzleDifficulty = (typeof DIFFICULTIES)[number];
/**
 * The Escape board each Puzzle Room level deals: the one place a level's size
 * is set. A size may ask for more moves than its boards have; it then deals
 * its deepest ones (`preparedPuzzle`).
 */
export const BOARD_SIZE_BY_LEVEL: Record<PuzzleDifficulty, BoardSize> = {
  easy: 5,
  standard: 6,
  hard: 6,
};
/** The Escape board a vigil gets, whatever its difficulty. */
export const NIGHT_RITE_BOARD_SIZE: BoardSize = 6;
export type GenerationProfile = {
  board: { minMoves: number; maxMoves: number; maxRemovedBlocks: number };
  lab: LabSize;
  grid: { candidateCount: number; targetRounds: number };
  ritual: { linkedRules: number; ruleDepth: number };
};
export type GenerationSettings = {
  version: 1;
  nightDifficulty: PuzzleDifficulty;
  profiles: Record<PuzzleDifficulty, GenerationProfile>;
};
export type GenerationSnapshot = {
  revision: number;
  settings: GenerationSettings;
};
export const DEFAULT_GENERATION: GenerationSettings = {
  version: 1,
  nightDifficulty: 'hard',
  profiles: {
    easy: {
      board: { minMoves: 5, maxMoves: 9, maxRemovedBlocks: 3 },
      lab: { ...LAB_SIZES[1] },
      grid: { candidateCount: 16, targetRounds: 1 },
      ritual: { linkedRules: 0, ruleDepth: 0 },
    },
    standard: {
      board: { minMoves: 14, maxMoves: 20, maxRemovedBlocks: 1 },
      lab: { ...LAB_SIZES[3] },
      grid: { candidateCount: 24, targetRounds: 2 },
      ritual: { linkedRules: 1, ruleDepth: 2 },
    },
    hard: {
      board: { minMoves: 28, maxMoves: 32, maxRemovedBlocks: 0 },
      lab: { ...LAB_SIZES[5] },
      grid: { candidateCount: 40, targetRounds: 4 },
      ritual: { linkedRules: 2, ruleDepth: 3 },
    },
  },
};
export type TuningField = {
  key: string;
  label: string;
  min: number;
  max: number;
  /** The value of a published revision that does not name this field. */
  absent?: number;
};
const LAB_MAX_POURS = Math.max(...STORED_LAB_SIZES.map((s) => s.maxMoves));
export const TUNING_FIELDS: Record<Pattern, TuningField[]> = {
  board: [
    { key: 'minMoves', label: 'Minimum optimal slides', min: 1, max: 32 },
    { key: 'maxMoves', label: 'Maximum optimal slides', min: 1, max: 32 },
    {
      key: 'maxRemovedBlocks',
      label: 'Layout simplification budget',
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
export function puzzleDifficulty(value: unknown): PuzzleDifficulty {
  if (!DIFFICULTIES.includes(value as PuzzleDifficulty))
    throw new UserError('Choose easy, standard, or hard difficulty.');
  return value as PuzzleDifficulty;
}
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new UserError('Choose valid generation settings.');
  return value as Record<string, unknown>;
}
/** Refuses a laboratory that no stored board can supply. */
function checkLab(level: PuzzleDifficulty, lab: LabSize) {
  const size = storedLabSize(lab.colors, lab.units);
  if (!size)
    throw new UserError(
      `${level}: no stored laboratory has ${lab.colors} liquids of ${lab.units} units. Choose ${labSizesText()}.`,
    );
  if (lab.maxMoves > size.maxMoves)
    throw new UserError(
      `${level}: ${lab.colors} liquids of ${lab.units} units support at most ${size.maxMoves} optimal pours. Lower the pour range or choose a larger laboratory.`,
    );
}
export function generationSettings(value: unknown): GenerationSettings {
  const raw = record(value);
  if (raw.version !== 1)
    throw new UserError('Unsupported generation settings version.');
  const profiles = record(raw.profiles);
  const result = structuredClone(DEFAULT_GENERATION);
  result.nightDifficulty = puzzleDifficulty(raw.nightDifficulty);
  for (const level of DIFFICULTIES) {
    const profile = record(profiles[level]);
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
            `${level}: ${field.label} must be between ${field.min} and ${field.max}.`,
          );
        (result.profiles[level][pattern] as Record<string, number>)[field.key] =
          n;
      }
    }
    for (const kind of ['board', 'lab'] as const)
      if (
        result.profiles[level][kind].minMoves >
        result.profiles[level][kind].maxMoves
      )
        throw new UserError(
          `${level}: minimum ${kind} moves must not exceed maximum moves.`,
        );
    checkLab(level, result.profiles[level].lab);
    const ritual = result.profiles[level].ritual;
    if (ritual.linkedRules > Math.max(0, ritual.ruleDepth - 1))
      throw new UserError(
        `${level}: linked controls need an earlier rule step; increase ordered rule steps.`,
      );
  }
  for (let i = 1; i < DIFFICULTIES.length; i++) {
    const previous = result.profiles[DIFFICULTIES[i - 1]],
      next = result.profiles[DIFFICULTIES[i]];
    for (const kind of ['board', 'lab'] as const)
      if (next[kind].minMoves <= previous[kind].maxMoves)
        throw new UserError(
          'Movement difficulty ranges must increase without overlapping.',
        );
    if (
      next.grid.targetRounds < previous.grid.targetRounds ||
      next.ritual.linkedRules < previous.ritual.linkedRules ||
      next.ritual.ruleDepth < previous.ritual.ruleDepth ||
      next.lab.colors * next.lab.units <
        previous.lab.colors * previous.lab.units
    )
      throw new UserError(
        'Reasoning complexity and total liquid (liquids times units per vial) must not decrease at higher difficulties.',
      );
  }
  return result;
}
export function movementOptions(
  profile: GenerationProfile,
  kind: 'board',
): BoardGenerationOptions;
export function movementOptions(
  profile: GenerationProfile,
  kind: 'lab',
): LabGenerationOptions;
export function movementOptions(
  profile: GenerationProfile,
  kind: 'board' | 'lab',
): BoardGenerationOptions | LabGenerationOptions {
  return { ...profile[kind] };
}
/**
 * The laboratory a table's vigil gets: always the one size its board, turns
 * and vials are laid out for. The night difficulty sets only the pour range,
 * held to what that size can reach.
 */
export function nightLabOptions(
  profile?: GenerationProfile,
): LabGenerationOptions {
  const { colors, units, minMoves, maxMoves } = NIGHT_LAB_SIZE;
  return {
    colors,
    units,
    minMoves: Math.min(profile?.lab.minMoves ?? minMoves, maxMoves),
    maxMoves: Math.min(profile?.lab.maxMoves ?? maxMoves, maxMoves),
  };
}
