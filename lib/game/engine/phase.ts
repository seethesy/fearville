import { uuid, phaseName, type Game, type Phase } from '../types.ts';
import { log } from './shared.ts';
import { rulesFor } from './script.ts';
import { releaseResults } from '../rules/night-results.ts';
/**
 * The fields a snapshot leaves out, so a restore leaves them as they are:
 * the running record of the table, what players wrote for themselves,
 * finished games, whether the table is online and who is in which
 * conversation.
 */
export const UNSAVED: ReadonlySet<string> = new Set<keyof Game>([
  'history',
  'messages',
  'messageReads',
  'log',
  'notebooks',
  'recaps',
  'online',
  'squareKept',
]);
// The role set and the Night Rite's settings save at every tap: a run of them
// in the lobby is one decision, and undoing it takes back the whole run.
export const ROLE_SET_RUN = 'Choose the roles';
export const RITE_RUN = 'Set up the Night Rite';
const RUNS = [ROLE_SET_RUN, RITE_RUN];
export function snapshot(g: Game, text: string, at: number) {
  // Automatic play has no rewind, so it keeps no snapshots.
  if (g.director) return;
  if (
    g.phase === 'lobby' &&
    RUNS.includes(text) &&
    g.history.at(-1)?.text === text
  )
    return;
  const state = Object.fromEntries(
    Object.entries(g).filter(([key]) => !UNSAVED.has(key)),
  );
  g.history.push({ id: uuid(), text, at, before: JSON.stringify(state) });
}
export function setPhase(g: Game, phase: Phase, at: number, seconds?: number) {
  if (g.phase === 'ended' && phase !== 'ended') {
    delete g.gameEndedAt;
    delete g.mvpVotes;
    delete g.storyNotes;
  }
  g.phase = phase;
  delete g.nightChoicePausedAt;
  // However the night ends, what it told the players reaches them with it.
  releaseResults(g, at);
  delete g.nightByHand;
  if (phase === 'ended') {
    g.gameEndedAt ??= at;
    g.players.forEach((p) => (p.publicAlive = p.alive));
    rulesFor(g).finish?.(g, at);
  }
  if (phase === 'dayReview' && g.director)
    seconds = rulesFor(g).reviewSeconds?.(g) || seconds;
  g.remaining = g.sandbox ? 0 : (seconds ?? g.timers[phase] ?? 0);
  g.deadline = g.sandbox ? null : g.remaining ? at + g.remaining * 1000 : null;
  log(g, phaseName[phase] + (g.day ? ' · Day ' + g.day : ''), at, true);
}
