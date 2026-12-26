import { openPuzzle } from '@/lib/puzzles/attempts';
import { UserError } from '@/lib/http';
import { checkOrigin, errorResponse, json, limited } from '@/lib/http';
import { puzzleRequest, createPuzzle } from '@/lib/rite/puzzle';
import { readFlags } from '@/lib/flags/flags';
import {
  PUZZLE_GAME_OFF,
  puzzleGameOn,
  puzzleGamesOn,
} from '@/lib/flags/catalog';
import { offeredLevels } from '@/lib/rite/bank';
import { readGeneration } from '@/lib/rite/generation-store';

/** The games the Puzzle Room offers, each with the levels it can be played at. */
export async function GET(request: Request) {
  try {
    return json({
      games: puzzleGamesOn(await readFlags()).map((pattern) => ({
        pattern,
        levels: offeredLevels(pattern),
      })),
    });
  } catch (error) {
    return errorResponse(error, request);
  }
}
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    await limited(request, 'standalone-puzzles', 20);
    const raw = await request.text();
    if (raw.length > 2048) throw new UserError('Request is too large.');
    const input = puzzleRequest(JSON.parse(raw));
    if (!puzzleGameOn(await readFlags(), input.pattern))
      throw new UserError(PUZZLE_GAME_OFF);
    const snapshot = await readGeneration(input.revision);
    const puzzle = createPuzzle(input, snapshot);
    const { pattern, seed, level, revision, difficulty, edition } = puzzle;
    return json({
      puzzle: {
        pattern,
        seed,
        level,
        revision,
        difficulty,
        edition,
        ...openPuzzle(puzzle),
      },
    });
  } catch (error) {
    return errorResponse(error, request);
  }
}
