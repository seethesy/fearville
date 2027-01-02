// One AI game: a table every seat of which is a CPU player and which the AI
// Storyteller runs. It is the game real tables play, moved by the same clock,
// commands and server turns. Only the players differ, and each of them is
// shown its own view and nothing else (lib/game/cpu/).
//
// It moves from one moment to the next: the next deadline, the server's next
// turn or the next thing a player does. All of it follows from the settings,
// so the same ones play the same game, and any step of it can be repeated.
import { drawsFor } from '../game/cpu/draw.ts';
import { newMind } from '../game/cpu/read.ts';
import { newRecord } from '../game/cpu/record.ts';
import { nextDeadline } from '../game/engine.ts';
import { directorWake } from '../game/storyteller/director.ts';
import { startAutomatic } from '../game/storyteller/start.ts';
import { newGame, newPlayer } from '../game/types.ts';
import { view } from '../game/view.ts';
import type { MatchEvent } from './events.ts';
import { Moment } from './moment.ts';
import { askedOf, type GameSettings } from './settings.ts';
import { ENGINE, seatId, STARTS_AT, type Engine, type Match } from './state.ts';

export { seatId, STARTS_AT, type Match } from './state.ts';

/** Deals the table and begins the first night. */
export function startMatch(settings: GameSettings): Match {
  const game = newGame('AIGAME', 'AI Storyteller');
  game.assignmentSeed = settings.seed;
  game.script = settings.script;
  game.players = settings.seats.map((s, i) => ({
    ...newPlayer(s.name, i + 1),
    id: seatId(i + 1),
    avatar: s.avatar,
  }));
  // No account plays here, so no game of these is ever rated.
  game.unrated = true;
  game.automatic = {
    organizer: seatId(1),
    account: '',
    ...(settings.script === 'horrorsPlus' && { plus: true }),
  };
  const { scored, ...asked } = askedOf(settings);
  const director = startAutomatic(
    game,
    { id: seatId(1), host: false },
    settings.seed,
    STARTS_AT,
    scored,
    undefined,
    asked,
  );
  return {
    settings,
    dealt: game.players.map((p) => ({
      seat: p.id,
      role: p.role,
      curse: p.curse ?? '',
      charge: p.charge ?? '',
    })),
    game,
    director,
    revision: 1,
    now: STARTS_AT,
    minds: settings.seats.map((s, i) => ({
      ...newMind(seatId(i + 1), s.cpu),
      leans: impressionsOf(settings, seatId(i + 1)),
    })),
    open: newRecord(view(game, { id: '', host: false }, 1, STARTS_AT)),
    acts: [],
    stretch: '',
    asked: [],
    spent: {},
    steps: 0,
    events: 0,
    checks: { tried: 0, failed: [] },
  };
}

/** What a player makes of each of the others before anybody has done or said
 * a thing. It is no more than what settles a tie. */
function impressionsOf({ seed, seats }: GameSettings, me: string) {
  const draw = drawsFor(seed, me);
  const others = seats.map((_, i) => seatId(i + 1)).filter((id) => id !== me);
  return Object.fromEntries(
    others.map((id) => [id, 2 * draw(`first impression ${id}`) - 1]),
  );
}

/** When something next happens; null once the match is over. */
export function nextAt(m: Match): number | null {
  if (m.ending) return null;
  if (!m.stretch) return m.now;
  const times = [
    nextDeadline(m.game, m.now),
    directorWake(m.game, m.director, m.now),
    ...m.acts.map((a) => a.at),
  ].filter((t): t is number => t !== null);
  // A clock already past is caught up at once.
  return times.length ? Math.max(m.now, Math.min(...times)) : m.now;
}

/**
 * One moment of a match: everything due at `nextAt`. It changes the match
 * and returns what happened.
 */
export function step(m: Match, engine: Engine = ENGINE): MatchEvent[] {
  const at = nextAt(m);
  return at === null ? [] : new Moment(m, engine).play(at);
}
/** Plays a match to its end. */
export function playOut(m: Match, engine: Engine = ENGINE): MatchEvent[] {
  const events: MatchEvent[] = [];
  while (!m.ending) for (const e of step(m, engine)) events.push(e);
  return events;
}
/**
 * Plays a game again from its settings up to and including moment `steps`:
 * how a failed check is reached a second time.
 */
export function replay(
  settings: GameSettings,
  steps: number,
  engine: Engine = ENGINE,
): Match {
  const m = startMatch(settings);
  while (!m.ending && m.steps < steps) step(m, engine);
  return m;
}
