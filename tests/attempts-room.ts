// The server's side of the Puzzle Room on a store of its own, for tests.
import {
  playAttempt,
  startAttempt,
  type AttemptWord,
  type Owner,
} from '../lib/puzzles/attempts.ts';
import { puzzleShelf } from '../lib/puzzles/shelf.ts';
import type { PuzzleSource } from '../lib/puzzles/types.ts';
import { DEFAULT_GENERATION } from '../lib/rite/generation-settings.ts';
import type { StandalonePuzzle } from '../lib/rite/puzzle.ts';
import { answerSteps } from './puzzle-solving.ts';
import { migratedD1 } from './sqlite-d1.ts';

export const switchedOff = (...off: string[]) => ({
  off,
  maintenance: null,
  builds: {},
});
export const DAY = 24 * 60 * 60 * 1000;
export const guest: Owner = { account: null, guest: 'browser' };
export const ann: Owner = { account: 'ann', guest: null };
export const bob: Owner = { account: 'bob', guest: null };
export const free: Extract<PuzzleSource, { source: 'free' }> = {
  source: 'free',
  pattern: 'board',
  level: 1,
  seed: 'one',
};

/** The games of the Puzzle Room alone, switched on. */
export const ALL_ON = switchedOff();
type AskedFlags = Parameters<typeof startAttempt>[3]['flags'];
/** A store with two accounts, and what a page asks of it. */
export function room(usual: AskedFlags = null) {
  const { db, sqlite } = migratedD1();
  for (const id of ['ann', 'bob'])
    sqlite
      .prepare("INSERT INTO accounts(id,name,email,created) VALUES (?,?,'',0)")
      .run(id, id);
  const stored = (id: string) =>
    sqlite.prepare('SELECT * FROM puzzle_attempts WHERE id=?').get(id) as
      | Record<string, never>
      | undefined;
  return {
    db,
    sqlite,
    stored,
    solution: (id: string) =>
      answerSteps(JSON.parse(stored(id)!.puzzle) as StandalonePuzzle),
    start: (
      owner: Owner,
      wanted: PuzzleSource,
      now: number,
      holder = 'page',
      flags: AskedFlags = usual,
    ) =>
      startAttempt(db, owner, wanted, {
        holder,
        flags,
        generation: async () => ({ revision: 0, settings: DEFAULT_GENERATION }),
        now,
      }),
    play: (
      owner: Owner,
      word: Partial<AttemptWord> & { id: string },
      now: number,
    ) =>
      playAttempt(
        db,
        owner,
        { holder: 'page', from: 0, steps: [], ...word },
        now,
      ),
    shelf: (owner: Owner, now: number, browser: string | null = null) =>
      puzzleShelf(db, owner, { guest: browser, flags: usual, now }),
  };
}
