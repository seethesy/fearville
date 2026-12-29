import { openPuzzle } from '@/lib/puzzles/attempts';
import { UserError } from '@/lib/http';
import { checkOrigin, errorResponse, json, limited } from '@/lib/http';
import { createPuzzle } from '@/lib/rite/puzzle';
import { readFlags } from '@/lib/flags/flags';
import { roomGamesOn } from '@/lib/flags/catalog';
import { gameLevels, isPattern } from '@/lib/puzzles/games';
import { playable } from '@/lib/puzzles/gate';
import { roomRequest } from '@/lib/puzzles/request';
import { offeredLevels } from '@/lib/rite/bank';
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
    const game = playable(await readFlags(), asked.pattern, asked.level);
    const input = { ...asked, pattern: game };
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
