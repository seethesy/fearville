import { rulesFor } from '../engine/script.ts';
import {
  uuid,
  HMS_ROLES,
  type Game,
  type Player,
  type Command,
  type NightChoice,
} from '../types.ts';
import { requireThat } from '../engine/shared.ts';
import { type Task, ST, isHms, clean } from './shared.ts';
import { hmsTasks } from './tasks.ts';
import { heldInPause, resumeNightChoices } from './choice-clock.ts';
import { wakeChosen } from './waking.ts';
// What a player may submit during the night-choice window.
export type ChoiceSpec = {
  count: number;
  text: boolean;
  guesses: 'free' | 'members' | null;
  members: string[];
  optional: boolean;
  min?: number; // fewer picks than `count` are allowed (Werewolf)
  guessLimit?: number; // most guesses allowed (the Dreameater's one)
  label: string;
  flag?: string; // label of an optional yes/no the player may tick
  // A list the player picks one value from (Hexer: the curse).
  pick?: { label: string; options: { value: string; label: string }[] };
  eligible: (q: Player) => boolean;
};
// Tasks each player may answer during the night-choice window.
export function choiceTasks(g: Game) {
  const list = hmsTasks(g).filter((t) => t.player && t.player !== ST);
  return list.filter((t) => {
    const p = g.players.find((q) => q.id === t.player)!;
    return p.alive || t.role === 'nightmare';
  });
}
// A timed Night Rite's view-only lock caps the usual night-choice window. A
// choice that opens on its own timer mid-night (a Fractured player told their
// role, a player the Medium reached, a renewed window) keeps that timer, so
// one that opens after the lock still gets its full time.
function setDeadline(g: Game, t: Pick<Task, 'key'>) {
  return g.nightChoiceDeadlines?.[t.key] ?? sharedDeadline(g);
}
/** When the choices everybody makes together close. */
export function sharedDeadline(g: Game) {
  const deadline = g.nightChoiceDeadline ?? 0;
  return g.rite?.config.enabled &&
    g.rite.status === 'open' &&
    g.phase === 'night'
    ? Math.min(deadline, g.rite.lockUntil ?? deadline)
    : deadline;
}
/**
 * When a task's choice closes. It never does in a sandbox, nor while the
 * Storyteller has the night choices paused with time still left on it.
 */
export function nightChoiceDeadlineFor(g: Game, t: Pick<Task, 'key'>) {
  const deadline = setDeadline(g, t);
  return g.sandbox || heldInPause(g, deadline)
    ? Number.MAX_SAFE_INTEGER
    : deadline;
}
export function afterNightChoice(g: Game, t: Task, now: number) {
  // Automatic play keeps the whole window open, so a fast last choice never
  // cuts short what other seats are still being shown. A reply to a renewed
  // window closes that window alone.
  wakeChosen(g, now);
  if (g.director) return closeChoiceWindow(g, t.key);
  if (!nightChoicesReady(g, now)) return;
  resumeNightChoices(g, now);
  // Every answer is final now. A player it wakes still gets their own time.
  wakeChosen(g, now, true);
  g.nightChoiceDeadline = now;
  for (const task of g.nightChoiceTasks ?? [])
    if (g.nightChoices?.[task.key] && g.nightChoiceDeadlines?.[task.key])
      g.nightChoiceDeadlines[task.key] = now;
}
/** Wakes whoever could not be before the shared time was over. */
export function wakeAtDeadline(g: Game, now: number) {
  return (
    g.phase === 'night' &&
    g.nightChoicePausedAt === undefined &&
    now >= sharedDeadline(g) &&
    wakeChosen(g, now)
  );
}
// ---------------------------------------------------------------- renewed windows
//
// Automatic play never chooses for a seat. When a choice is still missing
// as its timer ends, the game stops and that seat alone gets a new private
// window; once it runs out, only that seat may ask for another.

/** The renewed window a task's missing choice has now, if any. */
export function choiceWindow(g: Game, key: string) {
  const pause = g.director?.pause;
  return pause?.reason === 'choice' ? pause.windows?.[key] : undefined;
}
/**
 * Gives a missing choice a fresh private window of the table's night choice
 * length. The stop gets a new id with it, so nothing that named the old
 * stop, or found every window run out, still applies.
 */
export function openChoiceWindow(g: Game, key: string, now: number) {
  const pause = g.director?.pause;
  if (!g.director || pause?.reason !== 'choice') return;
  const deadline = now + (g.timers.nightChoice ?? 60) * 1000;
  (g.nightChoiceDeadlines ??= {})[key] = deadline;
  const { lapsed: _lapsed, ...rest } = pause;
  g.director.pause = {
    ...rest,
    id: uuid(),
    windows: { ...pause.windows, [key]: { id: uuid(), deadline } },
  };
}
// A reply closes its window. The stop gets a new id; with no window left
// the stop is over and the night goes on.
function closeChoiceWindow(g: Game, key: string) {
  const pause = g.director?.pause;
  if (!g.director || pause?.reason !== 'choice' || !pause.windows?.[key])
    return;
  const { [key]: _closed, ...windows } = pause.windows;
  delete g.nightChoiceDeadlines?.[key];
  const { lapsed: _lapsed, ...rest } = pause;
  if (Object.keys(windows).length)
    g.director.pause = { ...rest, id: uuid(), windows };
  else delete g.director.pause;
}
/** The seat's renewed window ran out and its choice is still missing. */
export function choiceLapsed(g: Game, t: Pick<Task, 'key'>, now: number) {
  const window = choiceWindow(g, t.key);
  return !!window && !g.nightChoices?.[t.key] && now >= window.deadline;
}
export function nightChoicesReady(g: Game, now: number) {
  if (g.sandbox) return true;
  if (!isHms(g))
    return g.nightChoiceDeadline === undefined || now >= g.nightChoiceDeadline;
  return (g.nightChoiceTasks ?? []).every((t) => {
    if (!choiceSpec(g, t)) return true;
    return !!g.nightChoices?.[t.key] || now >= nightChoiceDeadlineFor(g, t);
  });
}
/** When the last choice still owed closes, whether or not it is paused. */
function windowDeadline(g: Game) {
  const pending = (g.nightChoiceTasks ?? [])
    .filter((t) => choiceSpec(g, t) && !g.nightChoices?.[t.key])
    .map((t) => setDeadline(g, t));
  return pending.length ? Math.max(...pending) : (g.nightChoiceDeadline ?? 0);
}
/** The same, or null while the clock does not run: paused, or a sandbox. */
export function nightChoiceWindowDeadline(g: Game) {
  const deadline = windowDeadline(g);
  return g.sandbox || heldInPause(g, deadline) ? null : deadline;
}
/**
 * When the viewer's own choice closes, or the shared time of a player who has
 * none; null as above. Never another player's time: that would show that
 * somebody was woken.
 */
export function ownWindowDeadline(g: Game, t: Pick<Task, 'key'> | null) {
  const deadline = t ? setDeadline(g, t) : sharedDeadline(g);
  return g.sandbox || heldInPause(g, deadline) ? null : deadline;
}
/**
 * Seconds the paused night choices have left, or null when none is paused:
 * all of them, or with `own` only what that player may know of.
 */
export function nightChoiceTimeLeft(
  g: Game,
  own?: { task: Pick<Task, 'key'> | null },
) {
  const deadline = !own
    ? windowDeadline(g)
    : own.task
      ? setDeadline(g, own.task)
      : sharedDeadline(g);
  return heldInPause(g, deadline)
    ? Math.ceil((deadline - g.nightChoicePausedAt!) / 1000)
    : null;
}
export function validateChoice(g: Game, t: Task, c: Command): NightChoice {
  const spec = choiceSpec(g, t);
  requireThat(spec, 'This night choice is no longer available.');
  const choice: NightChoice = { id: uuid(), target: '', target2: '' };
  if (c.pass === true) {
    requireThat(spec.optional, 'This choice cannot be skipped.');
    return { ...choice, pass: true };
  }
  const ids = [c.target, c.target2, c.target3]
    .slice(0, spec.count)
    .map((v) => clean(v))
    .filter((v, i) => v || !spec.min || i < spec.min);
  if (spec.count) {
    requireThat(
      new Set(ids).size === ids.length &&
        ids.length >= (spec.min ?? spec.count) &&
        ids.every((id) =>
          g.players.some((p) => p.id === id && spec.eligible(p)),
        ),
      spec.count === 1
        ? 'Choose an eligible player.'
        : `Choose ${spec.count} different eligible players.`,
    );
    [choice.target, choice.target2, choice.target3 = ''] = [
      ids[0],
      ids[1] ?? '',
      ids[2] ?? '',
    ];
  }
  if (spec.flag) choice.flag = c.flag === true;
  if (spec.pick) {
    const value = clean(c.pick);
    requireThat(
      spec.pick.options.some((o) => o.value === value),
      `${spec.pick.label}.`,
    );
    choice.pick = value;
  }
  if (spec.text) {
    const text = clean(c.text, 500);
    requireThat(text, 'Write your question.');
    choice.text = text;
  }
  if (spec.guesses) {
    const raw = Array.isArray(c.guesses) ? c.guesses.slice(0, 15) : [];
    const guesses = raw.map((x: { player?: unknown; role?: unknown }) => ({
      player: clean(x?.player),
      role: clean(x?.role),
    }));
    requireThat(
      guesses.every(
        (x) =>
          HMS_ROLES.some((r) => r.id === x.role) &&
          (spec.guesses === 'members'
            ? spec.members.includes(x.player)
            : g.players.some((p) => p.id === x.player && spec.eligible(p))),
      ) && new Set(guesses.map((x) => x.player)).size === guesses.length,
      'Guess one character per player.',
    );
    if (spec.guesses === 'members')
      requireThat(
        guesses.length === spec.members.length,
        'Guess a character for every member.',
      );
    else requireThat(guesses.length > 0, 'Make at least one guess, or pass.');
    requireThat(
      !spec.guessLimit || guesses.length <= spec.guessLimit,
      `Make at most ${spec.guessLimit} guess${spec.guessLimit === 1 ? '' : 'es'}.`,
    );
    choice.guesses = guesses;
  }
  return choice;
}

export function choiceSpec(g: Game, t: Task): ChoiceSpec | null {
  return rulesFor(g).choice(g, t);
}
