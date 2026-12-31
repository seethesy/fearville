import { rulesFor } from '../engine/script.ts';
import {
  uuid,
  tableRoles,
  MAX_PLAYERS,
  type Game,
  type Player,
  type Command,
  type HeldUse,
  type NightChoice,
} from '../types.ts';
import { requireThat } from '../engine/shared.ts';
import { type Task, ST, isHms, clean } from './shared.ts';
import { hmsTasks } from './tasks.ts';
import {
  heldInPause,
  nightChoiceDeadlineFor,
  resumeNightChoices,
  setDeadline,
  sharedDeadline,
} from './choice-clock.ts';
export { nightChoiceDeadlineFor };
import { ownDeadline, wakeChosen } from './waking.ts';
// What a player may submit during the night-choice window.
export type ChoiceSpec = {
  count: number;
  text: boolean;
  // Rows of a player and a role: any players, or the `members`. 'roles' is
  // roles alone, as `guessRoles` asks.
  guesses: 'free' | 'members' | 'roles' | null;
  members: string[];
  /** How many different roles to name, and out of which. */
  guessRoles?: { count: number; roles: string[] };
  optional: boolean;
  min?: number; // fewer picks than `count` are allowed (Werewolf)
  label: string;
  // A use of an ability the player has once per game: what they are asked
  // before it is spent, with {who} and {pick} for the choice. `from` is the
  // fewest picks that spend it (the Supernova's second player).
  // `note`: what stands under the question in place of “once per game”.
  once?: { ask: string; from?: number; note?: string };
  flag?: string; // label of an optional yes/no the player may tick
  // A list the player picks one value from (Voodoo Doctor: the curse).
  // `open` shows every option as a row instead of behind a button.
  pick?: {
    label: string;
    options: { value: string; label: string }[];
    open?: true;
  };
  eligible: (q: Player) => boolean;
  // More players to name beside the visit, any number and none visited. With
  // it the visit may be left out.
  also?: { label: string; eligible: (q: Player) => boolean };
  // Vayu: who is visiting them, and where each of those may be sent instead.
  visitors?: { id: string; to: string[] }[];
  // Wukong: the abilities they may use tonight, beside the visit or instead of
  // it, and what each asks for. One that names nobody asks for nothing.
  uses?: {
    role: string;
    label: string;
    once?: ChoiceSpec['once'];
    spec: ChoiceSpec | null;
  }[];
  // What everybody who can't be chosen is marked with, in place of a reason of
  // their own: telling the cases apart would say something the player must not
  // be told.
  barred?: string;
};
// Tasks each player may answer during the night-choice window.
export function choiceTasks(g: Game) {
  const list = hmsTasks(g).filter((t) => t.player && t.player !== ST);
  return list.filter((t) => {
    const p = g.players.find((q) => q.id === t.player)!;
    return p.alive || t.role === 'nightmare';
  });
}
export function afterNightChoice(g: Game, t: Task, now: number) {
  // Automatic play keeps the whole window open, so a fast last choice never
  // cuts short what other seats are still being shown. A reply to a renewed
  // window closes that window alone.
  wakeChosen(g, now);
  if (g.director) return closeChoiceWindow(g, t.key);
  if (openLastChoice(g, now)) return;
  if (nightChoicesReady(g, now)) closeChoices(g, now);
}
/**
 * Opens the round of whoever chooses last, once every other choice is final:
 * all are in, or their time is over. It has a clock of its own, and nobody
 * else is told that the night waits for one player more.
 */
export function openLastChoice(g: Game, now: number) {
  const last = rulesFor(g).lastChoice;
  if (!last?.due(g) || g.phase !== 'night' || !allChosen(g, now)) return false;
  const deadline = ownDeadline(g, now, last.seconds);
  closeChoices(g, now);
  last.open(g, deadline);
  return true;
}
/** Whether somebody who has answered may still change their choice. */
export const choicesOpen = (g: Game, now: number) =>
  (g.nightChoiceTasks ?? []).some(
    (t) => g.nightChoices?.[t.key] && now < nightChoiceDeadlineFor(g, t),
  );
/** Closes every choice, once nobody is left to answer: from here on none changes. */
export function closeChoices(g: Game, now: number) {
  resumeNightChoices(g, now);
  // Every answer is final now. A player it wakes still gets their own time.
  wakeChosen(g, now, true);
  // Time that is over stays over when it was: a player who chooses after
  // everybody else moves no clock that others see.
  g.nightChoiceDeadline = Math.min(g.nightChoiceDeadline ?? now, now);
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
  return allChosen(g, now) && !rulesFor(g).lastChoice?.due(g);
}
/** Whether every choice that is open so far is in, or its time is over. */
const allChosen = (g: Game, now: number) =>
  (g.nightChoiceTasks ?? []).every(
    (t) =>
      !choiceSpec(g, t) ||
      !!g.nightChoices?.[t.key] ||
      now >= nightChoiceDeadlineFor(g, t),
  );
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
type Guesses = NonNullable<NightChoice['guesses']>;
/** The guesses a choice was sent with, checked against what it asks for. */
function guessesFrom(g: Game, spec: ChoiceSpec, sent: unknown): Guesses {
  const guesses = (Array.isArray(sent) ? sent.slice(0, MAX_PLAYERS) : []).map(
    (x: { player?: unknown; role?: unknown }) => ({
      player: spec.guesses === 'roles' ? '' : clean(x?.player),
      role: clean(x?.role),
    }),
  );
  if (spec.guesses === 'roles') {
    const { count, roles } = spec.guessRoles!;
    requireThat(
      guesses.every((x) => roles.includes(x.role)) &&
        new Set(guesses.map((x) => x.role)).size === guesses.length &&
        guesses.length === count,
      `Choose ${count} different roles.`,
    );
    return guesses;
  }
  requireThat(
    guesses.every(
      (x) =>
        tableRoles(g).some((r) => r.id === x.role) &&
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
  return guesses;
}
/** The players named beside the visit; the one visited needs no naming. */
function alsoFrom(
  g: Game,
  { eligible }: NonNullable<ChoiceSpec['also']>,
  sent: unknown,
  visited: string,
) {
  const ids = (Array.isArray(sent) ? sent.slice(0, MAX_PLAYERS) : []).map(
    (id: unknown) => clean(id),
  );
  requireThat(
    ids.every((id) => g.players.some((p) => p.id === id && eligible(p))),
    'Choose an eligible player.',
  );
  return [...new Set(ids)].filter((id) => id !== visited);
}
/** Where the visitors who are not to come are sent. */
function sendsFrom(
  visitors: NonNullable<ChoiceSpec['visitors']>,
  sent: unknown,
): NonNullable<NightChoice['sends']> {
  const sends = (Array.isArray(sent) ? sent.slice(0, MAX_PLAYERS) : []).map(
    (x: { visitor?: unknown; to?: unknown }) => ({
      visitor: clean(x?.visitor),
      to: clean(x?.to),
    }),
  );
  requireThat(
    new Set(sends.map((x) => x.visitor)).size === sends.length &&
      sends.every((x) =>
        visitors.some((v) => v.id === x.visitor && v.to.includes(x.to)),
      ),
    'Send each visitor to another living player they don’t already visit.',
  );
  return sends;
}
/** The ability Wukong uses tonight, asked for what its own card would ask. */
function heldUseFrom(
  g: Game,
  uses: NonNullable<ChoiceSpec['uses']>,
  sent: unknown,
): HeldUse | undefined {
  if (!sent || typeof sent !== 'object') return undefined;
  const asked = sent as Partial<Record<keyof HeldUse, unknown>>;
  const use = uses.find((u) => u.role === clean(asked.role));
  requireThat(use, 'Choose an ability you can use tonight.');
  if (!use.spec) return { role: use.role };
  const { target, guesses, also } = choiceFrom(g, use.spec, {
    action: 'nightChoice',
    target: asked.target,
    guesses: asked.guesses,
    also: asked.also,
  });
  return {
    role: use.role,
    ...(target && { target }),
    ...(guesses && { guesses }),
    ...(also?.length && { also }),
  };
}
export function validateChoice(g: Game, t: Task, c: Command): NightChoice {
  const spec = choiceSpec(g, t);
  requireThat(spec, 'This night choice is no longer available.');
  const choice = choiceFrom(g, spec, c);
  if (spec.uses) {
    const use = heldUseFrom(g, spec.uses, c.use);
    if (use) choice.use = use;
    requireThat(
      choice.target || use,
      spec.uses.length
        ? 'Choose a player to visit or an ability to use.'
        : 'Choose a player to visit.',
    );
  }
  return choice;
}
function choiceFrom(g: Game, spec: ChoiceSpec, c: Command): NightChoice {
  const choice: NightChoice = { id: uuid(), target: '', target2: '' };
  if (c.pass === true) {
    requireThat(spec.optional, 'This choice cannot be skipped.');
    return { ...choice, pass: true };
  }
  const ids = [c.target, c.target2, c.target3]
    .slice(0, spec.count)
    .map((v) => clean(v))
    .filter((v, i) => v || i < (spec.min ?? spec.count));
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
      ids[0] ?? '',
      ids[1] ?? '',
      ids[2] ?? '',
    ];
  }
  if (spec.also) {
    choice.also = alsoFrom(g, spec.also, c.also, choice.target);
    requireThat(
      choice.target || choice.also.length,
      'Choose at least one player.',
    );
  }
  if (spec.visitors) choice.sends = sendsFrom(spec.visitors, c.sends);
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
  if (spec.guesses) choice.guesses = guessesFrom(g, spec, c.guesses);
  return choice;
}

export function choiceSpec(g: Game, t: Task): ChoiceSpec | null {
  return rulesFor(g).choice(g, t);
}
