// What an admin needs to play more games of a setup without filling the form
// in again: the settings and deals of games there are, and templates.
import {
  commit,
  db,
  rethrowPublic,
  type Admin,
} from '@/lib/admin/service/audit';
import { assertSQL } from '@/lib/admin/lobbies';
import { UserError } from '../http/response.ts';
import type { Deals, Kept } from './again.ts';
import { seedOf, type RunSettings } from './settings.ts';
import { templateChange, templatesOf } from './templates.ts';

const missing = () => new UserError('There is no such AI game.', 404);

type RunKept = { id: string; games: number; settings: string };
const keptRun = (id: string) =>
  db()
    .prepare('SELECT id,games,settings FROM ai_runs WHERE id=?')
    .bind(id)
    .first<RunKept>();
const gameOfRun = (id: number) =>
  Number.isSafeInteger(id)
    ? db()
        .prepare(
          "SELECT id,run,seed FROM ai_games WHERE id=? AND state!='running'",
        )
        .bind(id)
        .first<{ id: number; run: string; seed: string }>()
    : null;

/** The settings of a set, or of one game with the players it had. */
export async function againOf(from: {
  game?: number;
  set?: string;
}): Promise<Kept> {
  const game = from.game ? await gameOfRun(from.game) : null;
  if (from.game && !game) throw missing();
  const run = await keptRun(game?.run ?? from.set ?? '');
  if (!run) throw missing();
  const players = game
    ? await db()
        .prepare(
          'SELECT archetype,skill FROM ai_game_seats WHERE game=? ORDER BY seat',
        )
        .bind(game.id)
        .all<NonNullable<Kept['game']>['players'][number]>()
    : null;
  return {
    run: run.id,
    games: run.games,
    settings: JSON.parse(run.settings) as unknown,
    game: game && { id: game.id, players: players!.results },
  };
}

/** The seeds of the deals a request wants played again, or none. */
export async function seedsOf(deals: unknown): Promise<string[] | undefined> {
  if (deals === undefined) return undefined;
  const { run, game } = (deals ?? {}) as Partial<Deals>;
  if (game !== undefined) {
    const kept = await gameOfRun(Number(game));
    if (!kept) throw missing();
    return [kept.seed];
  }
  const kept = await keptRun(String(run));
  if (!kept) throw missing();
  // Worked out and not read from its games: some may be deleted by now.
  const settings = JSON.parse(kept.settings) as RunSettings;
  return Array.from({ length: kept.games }, (_, i) =>
    seedOf(kept.id, i + 1, settings),
  );
}

export const allTemplates = async () => ({
  templates: await templatesOf(db()),
});
/** Saves, renames, updates or deletes a template, and says how all are now. */
export async function changeTemplate(
  admin: Admin,
  body: Record<string, unknown>,
) {
  const change = await templateChange(db(), body, Date.now());
  const { did, id, name, statement, from } = change;
  try {
    await commit(
      admin,
      `ai games template ${did}`,
      { template: name },
      {
        target: `AI template ${id}`,
        statements: [
          // Another change may have come between the look and this one.
          ...(from === undefined
            ? []
            : [
                assertSQL(
                  'EXISTS (SELECT 1 FROM ai_templates WHERE id=? AND revision=?)',
                  id,
                  from,
                ),
              ]),
          statement,
        ],
        output: '',
      },
    );
  } catch (e) {
    rethrowPublic(e);
  }
  return { id, ...(await allTemplates()) };
}
