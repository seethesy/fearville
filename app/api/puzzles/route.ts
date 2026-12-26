import { UserError } from '@/lib/http';
import { checkOrigin, errorResponse, json, limited } from '@/lib/http';
import { puzzleRequest, createPuzzle } from '@/lib/rite/puzzle';
import { readFlags } from '@/lib/flags/flags';
import { PUZZLE_GAME_OFF, puzzleGameOn } from '@/lib/flags/catalog';
import { readGeneration } from '@/lib/rite/generation-store';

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
    return json({ puzzle: createPuzzle(input, snapshot) });
  } catch (error) {
    return errorResponse(error, request);
  }
}
