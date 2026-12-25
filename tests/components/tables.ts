// The table views the component tests render. They are built here, in Node,
// because the engine that builds a view runs only on the server; each test
// file reads them with `inject('tables')`.
import type { TestProject } from 'vitest/node';
import { view, type GameView } from '../../lib/game/view';
import { buildFixture, type FixtureId } from '../../lib/staging/fixtures';

/** A staging fixture as the Storyteller sees it, or a seat, counting from 1. */
function tableView(fixture: FixtureId, seat?: number): GameView {
  const now = Date.now();
  const game = buildFixture(fixture, now);
  const actor = seat
    ? { id: game.players[seat - 1].id, host: false }
    : { id: 'host', host: true };
  return view(game, actor, 1, now);
}

const tables = () => ({
  /** The Storyteller's lobby. */
  lobby: tableView('lobby'),
  /** Player 1 on the second night. */
  secondNight: tableView('night-2-no-rite', 1),
});

declare module 'vitest' {
  interface ProvidedContext {
    tables: ReturnType<typeof tables>;
  }
}

export default function setup(project: TestProject) {
  project.provide('tables', tables());
}
