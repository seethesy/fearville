import { openPuzzle } from '@/lib/puzzles/open';
import { UserError } from '@/lib/http';
import { checkOrigin, errorResponse, json, limited } from '@/lib/http';
import { readFlags } from '@/lib/flags/flags';
import { roomGamesOn } from '@/lib/flags/catalog';
import { gameLevels, isPattern } from '@/lib/puzzles/games';
import { requirePlayable } from '@/lib/puzzles/gate';
import { dealPuzzle } from '@/lib/puzzles/room-deals';
import { roomRequest } from '@/lib/puzzles/request';
import { offeredLevels } from '@/lib/rite/bank';
import { difficultyOf } from '@/lib/rite/levels';
import { readGeneration } from '@/lib/rite/generation-store';

/** The games the Puzzle Room offers, each with the levels it can be played at. */
export async function GET(request: Request) {
  try {
    return json({
      games: roomGamesOn(await readFlags()).map((pattern) => ({
        pattern,
        levels: isPattern(pattern)
          ? offeredLevels(pattern)
          : gameLevels(pattern),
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
    const asked = roomRequest(JSON.parse(raw));
    requirePlayable(await readFlags(), asked.pattern, asked.level);
    const puzzle = await dealPuzzle(asked, readGeneration);
    const { pattern, seed, level, revision } = puzzle;
    return json({
      puzzle: {
        pattern,
        seed,
        level,
        revision,
        // The level's old name, for pages opened before there were levels.
        difficulty: difficultyOf(level),
        ...('answer' in puzzle ? {} : { edition: puzzle.edition }),
        // No attempt names this puzzle, so its words get a salt of their own.
        ...openPuzzle(puzzle, crypto.randomUUID()),
      },
    });
  } catch (error) {
    return errorResponse(error, request);
  }
}
