import { logTableFault, UserError } from '../../http/response.ts';
import { holdResults, releaseResults } from '../rules/night-results.ts';
import {
  choicesOpen,
  choiceSpec,
  closeChoices,
  nightChoicesReady,
  openLastChoice,
} from '../rules/choices.ts';
import { pendingDeath } from '../rules/night.ts';
import { settledFields, type NightFields } from '../rules/settled.ts';
import { INTRODUCTIONS, nightUnderWay } from '../rules/waking.ts';
import type { Command, Game } from '../types.ts';
import { execute } from './execute.ts';
import { tasks } from './lifecycle.ts';
// The app's own part of a night at a Storyteller's table. It tells the
// introductions as the first night falls and, once every choice is in, works
// through the night's order: each task that needs no decision is finished
// with the very command the Storyteller would send, and the first that needs
// one waits for them. What the tasks tell the players goes out all at once,
// when the last is finished.

const HOST = { id: 'host', host: true };
/** The Storyteller's own commands for the task at hand. */
const BY_HAND = ['night', 'nightSkip'];

const nextTask = (g: Game) => tasks(g).find((t) => !t.done);
const nightCommand = (
  g: Game,
  task: string,
  fields: NightFields = {},
): Command => ({ ...fields, action: 'night', task, night: g.night });

/**
 * Tells the Haunts and the Horror who they are with, as the first night falls
 * and before anybody chooses. It belongs to the night's beginning: taking a
 * later step back never takes it back.
 */
export function introduce(g: Game, now: number) {
  let told = false;
  while (g.phase === 'night' && !pendingDeath(g)) {
    const task = nextTask(g);
    if (!task || !INTRODUCTIONS.includes(task.key)) break;
    const decisions = g.history.length;
    execute(g, HOST, nightCommand(g, task.key), now);
    g.history.length = decisions;
    g.nightResults![task.key].auto = true;
    told = true;
  }
  return told;
}

/**
 * Applies a command to the game, holding back what it tells the players while
 * the night's tasks are worked through. A preview holds nothing: it shows the
 * Storyteller what would be said.
 */
export function executeAtTable(
  g: Game,
  actor: Parameters<typeof execute>[1],
  c: Command,
  now: number,
) {
  const step = () => execute(g, actor, c, now);
  const hold =
    c.action === 'night' &&
    !c.preview &&
    g.phase === 'night' &&
    !INTRODUCTIONS.includes(String(c.task));
  const summary = hold ? holdResults(g, step) : step();
  if (g.phase !== 'night' || g.director) return summary;
  if (BY_HAND.includes(c.action)) delete g.nightByHand;
  // Taken back into a night whose choices are in: the tasks are theirs again.
  else if (['undo', 'rewind'].includes(c.action) && choicesIn(g, now))
    g.nightByHand = true;
  return summary;
}

/**
 * Whether the night's tasks may be worked through. A Sandbox night has no
 * clock, so there every choice is in, or the Storyteller has begun.
 */
function choicesIn(g: Game, now: number) {
  if (!nightChoicesReady(g, now)) return false;
  return (
    !g.sandbox ||
    nightUnderWay(g) ||
    (g.nightChoiceTasks ?? []).every(
      (t) => g.nightChoices?.[t.key] || !choiceSpec(g, t),
    )
  );
}

/**
 * Whether the Storyteller put a task off that is still to do. What follows it
 * in the night's order may hang on it, so they finish each task themselves
 * until the one they put off is done.
 */
const putOff = (g: Game) =>
  !!g.deferredNightTasks?.length &&
  tasks(g).some((t) => !t.done && g.deferredNightTasks!.includes(t.key));

/**
 * Everything the app does by itself in the night as it stands now, after a
 * command or once a timer has run out. Doing it again changes nothing. A
 * table the server runs is its director's.
 */
export function playNight(g: Game, now: number): boolean {
  if (g.phase !== 'night' || g.director) return false;
  let moved = introduce(g, now);
  moved = openLastChoice(g, now) || moved;
  const free = () => !g.nightByHand && !putOff(g) && choicesIn(g, now);
  // The last player still choosing may have left the table.
  if (free() && !g.sandbox && choicesOpen(g, now)) {
    closeChoices(g, now);
    moved = true;
  }
  while (free() && !pendingDeath(g)) {
    const task = nextTask(g);
    const fields = task && settledFields(g, task);
    if (!task || !fields) break;
    if (!finish(g, nightCommand(g, task.key, fields), now)) break;
    moved = true;
  }
  if (tasksFinished(g)) moved = releaseResults(g, now) || moved;
  return moved;
}
/** Only the deaths are left, which the dawn settles. */
export const tasksFinished = (g: Game) =>
  tasks(g).every((t) => t.done || t.key === 'deaths');

/**
 * Finishes one task, or leaves the game as it was when the engine refuses it:
 * something about it is the Storyteller's after all, such as what a player
 * feared by the visit they just made is told.
 */
function finish(g: Game, c: Command, now: number) {
  const next = draft(g);
  try {
    holdResults(next, () => execute(next, HOST, c, now));
  } catch (error) {
    // Anything else is a fault of ours. The task waits all the same: a night
    // must never be stuck on a step nobody asked for.
    if (!(error instanceof UserError))
      logTableFault(error, 'GameTable.night', g.code);
    return false;
  }
  next.nightResults![String(c.task)].auto = true;
  for (const key of Object.keys(g))
    if (!(key in next)) delete (g as unknown as Record<string, unknown>)[key];
  Object.assign(g, next);
  return true;
}
/**
 * A copy to try a step on. The records only grow, so their entries are shared
 * with the game; the rest of it is copied whole.
 */
function draft(g: Game): Game {
  const {
    history,
    messages,
    log,
    decisions,
    recaps,
    notebooks,
    rite,
    ...rest
  } = g;
  return {
    ...structuredClone(rest),
    history: [...history],
    messages: [...messages],
    log: [...log],
    ...(decisions && { decisions: [...decisions] }),
    ...(recaps && { recaps }),
    ...(notebooks && { notebooks }),
    ...(rite && { rite }),
  };
}
