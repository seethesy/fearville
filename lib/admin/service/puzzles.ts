import { UserError } from '../../http/response.ts';
import {
  checkLevelsRise,
  generationSettings,
  DEFAULT_GENERATION,
  TUNING_FIELDS,
} from '../../rite/generation-settings';
import { CASES } from '../../rite/edition';
import { offeredLevels } from '../../rite/bank';
import { readGeneration } from '../../rite/generation-store';
import { createPuzzle, puzzleRequest } from '../../rite/puzzle';
import { assertSQL } from '../lobbies';
import { commit, db, type Admin } from './audit';

export async function puzzleTuningOverview() {
  return {
    ...(await readGeneration()),
    defaults: DEFAULT_GENERATION,
    fields: TUNING_FIELDS,
  };
}
export async function tunePuzzles(admin: Admin, body: Record<string, unknown>) {
  const settings = generationSettings(body.settings);
  if (body.action === 'preview') {
    const input = puzzleRequest({ ...body, edition: CASES });
    return { puzzle: createPuzzle(input, { revision: 0, settings }) };
  }
  if (body.action !== 'save') throw new UserError('Choose preview or save.');
  const before = await readGeneration();
  if (!Number.isSafeInteger(body.revision) || body.revision !== before.revision)
    throw new UserError('Puzzle tuning changed. Reload before saving.');
  // A page opened before there were levels sends three profiles; its editor
  // cannot see, or mend, the levels between them.
  if ((body.settings as { version?: unknown }).version === 2)
    checkLevelsRise(settings);
  // Check every level against certified movement-bank coverage before
  // publishing. Unsupported combinations can never strand live tables.
  for (const pattern of ['board', 'lab'] as const)
    for (const level of offeredLevels(pattern))
      createPuzzle(
        { pattern, level, seed: 'validate-profile' },
        { revision: 0, settings },
      );
  const revision = before.revision + 1;
  await commit(
    admin,
    'puzzles tune',
    { revision },
    {
      target: 'puzzle-generation',
      before: before.settings,
      after: settings,
      output: { revision },
      statements: [
        assertSQL(
          'COALESCE((SELECT MAX(revision) FROM puzzle_generation_versions),0)=?',
          before.revision,
        ),
        db()
          .prepare(
            'INSERT INTO puzzle_generation_versions(revision,settings,created) VALUES (?,?,?)',
          )
          .bind(revision, JSON.stringify(settings), Date.now()),
      ],
    },
  );
  return { revision, settings };
}
