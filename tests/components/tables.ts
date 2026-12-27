// The table views the component tests render. They are built here, in Node,
// because the engine that builds a view runs only on the server; each test
// file reads them with `inject('tables')`.
import type { TestProject } from 'vitest/node';
import { logOf } from '../../lib/ai-games/log';
import { NO_CHOICES } from '../../lib/game/dawn-plan';
import { execute, tasks } from '../../lib/game/engine';
import { dawnPlan } from '../../lib/game/engine/announce';
import { enqueueDeath } from '../../lib/game/rules/night';
import { newGame, newPlayer } from '../../lib/game/types';
import { view, type GameView } from '../../lib/game/view';
import { buildFixture, type FixtureId } from '../../lib/staging/fixtures';
import { aiSettings, play } from '../ai-table';
import { night } from '../night-answer';

/** A staging fixture as the Storyteller sees it, or a seat, counting from 1. */
function tableView(fixture: FixtureId, seat?: number): GameView {
  const now = Date.now();
  const game = buildFixture(fixture, now);
  const actor = seat
    ? { id: game.players[seat - 1].id, host: false }
    : { id: 'host', host: true };
  return view(game, actor, 1, now);
}

/** The Storyteller's night with seat 1's task open and these seats sent. */
function nightView(
  script: Parameters<typeof night>[0],
  role: string,
  state: 'healthy' | 'feared',
  sent?: number,
): GameView {
  const { g, task } = night(
    script,
    role,
    script === 'horrorsPlus' ? 2 : 1,
    state,
  );
  if (sent)
    g.nightChoices = {
      [task.key]: { id: 'sent', target: g.players[sent - 1].id, target2: '' },
    };
  return view(g, { id: 'host', host: true }, 1, Date.now());
}

const host = { id: 'host', host: true };
/** The end of a night in which seat 3 was attacked, with this role there. */
function dawnGame(role: string) {
  const { g } = night('horrorsPlus', 'tracker', 2);
  const victim = g.players[2];
  victim.role = victim.shown = role;
  enqueueDeath(g, victim.id, 'Wraith', { by: 'wraith' });
  return g;
}
/**
 * The night is over but for its deaths: the Storyteller's view, and what the
 * server answers once the Haunt who dies with a Hunter is chosen.
 */
function dawnView(role: string, haunt?: number) {
  const g = dawnGame(role);
  g.done = tasks(g)
    .filter((t) => t.key !== 'deaths')
    .map((t) => t.key);
  const now = Date.now();
  const hunterHaunt = haunt ? g.players[haunt - 1].id : '';
  return {
    game: view(g, host, 1, now),
    picked: dawnPlan(
      g,
      { ...NO_CHOICES, picks: { [g.players[2].id]: { hunterHaunt } } },
      now,
    ),
  };
}
/** Tonight's deaths are next, and seat 1's task was put off until after. */
function putOffView(): GameView {
  const g = dawnGame('judge');
  execute(g, host, { action: 'nightDefer' }, Date.now());
  return view(g, host, 1, Date.now());
}

/** Every step of the longest first night, each task skipped in turn. */
function longNight(): GameView[] {
  const g = newGame('LONG', 'Host');
  g.script = 'celestialsPlus';
  g.sandbox = true;
  g.players = [
    'grimreaper',
    'sunspot',
    'blackhole',
    'stargazer',
    'astrologist',
    'astronaut',
    'prophet',
    'guardianangel',
    'asterism',
    'quasar',
    'comet',
    'insomniac',
  ].map((role, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    role,
    shown: role,
  }));
  g.phase = 'night';
  g.night = 1;
  g.nightChoiceTasks = [];
  const now = Date.now();
  const steps = [view(g, host, 1, now)];
  while (steps.at(-1)!.tasks.some((t) => !t.done)) {
    execute(g, host, { action: 'nightSkip' }, now);
    steps.push(view(g, host, steps.length + 1, now));
  }
  return steps;
}

const tables = () => ({
  /** The Storyteller's lobby. */
  lobby: tableView('lobby'),
  /** Player 1 on the second night. */
  secondNight: tableView('night-2-no-rite', 1),
  /** The Storyteller's night, with one player's task open. */
  nights: {
    apothecary: nightView('horrorsPlus', 'apothecary', 'feared', 3),
    tracker: nightView('horrorsPlus', 'tracker', 'feared', 3),
    constellation: nightView('celestialsPlus', 'asterism', 'healthy'),
    putOff: putOffView(),
  },
  /** A night of fourteen tasks, one view for each step. */
  longNight: longNight(),
  /** The end of the night, with a death to announce. */
  dawns: { judge: dawnView('judge'), hunter: dawnView('hunter', 5) },
});

/** The whole log of an AI game of five CPU players. */
function aiGame() {
  const { match, events } = play(aiSettings('horrors', 5, 'shown'));
  return logOf(match, events, {
    id: 147,
    place: 1,
    of: 2,
    speeds: [8],
    realMs: 300_000,
    app: 'test',
    policy: 'test',
  });
}

declare module 'vitest' {
  interface ProvidedContext {
    tables: ReturnType<typeof tables>;
    aiGame: ReturnType<typeof aiGame>;
  }
}

export default function setup(project: TestProject) {
  project.provide('tables', tables());
  project.provide('aiGame', aiGame());
}
