// One line for each lantern on the Storyteller's path of the night: what a
// finished task came to, or what its player has chosen while it waits. Host
// only: both name what players do at night.
import { curseDef, role, type Game } from '../types.ts';
import { nameOf } from '../engine/shared.ts';
import { choiceSpec, type Task } from '../hms.ts';

const names = (g: Game, ids: (string | undefined)[]) =>
  ids
    .filter((id): id is string => !!id)
    .map((id) => nameOf(g, id))
    .join(', ');

/** What a finished task came to: "Player 3 · “Yes”", or nothing to say. */
export function resultLine(g: Game, key: string): string | undefined {
  const r = g.nightResults?.[key];
  if (!r) return undefined;
  if (r.skipped) return 'Skipped';
  if (r.passed) return 'Passed';
  return (
    [
      names(g, r.to ?? []),
      r.answer && `“${r.answer}”${r.untrue ? ' (false)' : ''}`,
      !r.answer && r.untrue && 'false',
    ]
      .filter(Boolean)
      .join(' · ') || undefined
  );
}

/** A guess in words: "Player 3 as Halo", or the role alone. */
export const guessLine = (g: Game, x: { player: string; role: string }) =>
  (x.player ? `${nameOf(g, x.player)} as ` : '') +
  (role(x.role)?.name ?? x.role);

/** What the task's player has chosen and sent, while the task waits. */
export function sentLine(g: Game, t: Task): string | undefined {
  const c = g.nightChoices?.[t.key];
  if (!c) return undefined;
  if (c.pass) return 'Passed';
  const pick = c.pick
    ? (choiceSpec(g, t)?.pick?.options.find((o) => o.value === c.pick)?.label ??
      curseDef(c.pick)?.name ??
      c.pick)
    : '';
  return (
    [
      names(g, [c.target, c.target2, c.target3]),
      pick,
      ...(c.guesses ?? []).map((x) => guessLine(g, x)),
      c.text && `“${c.text}”`,
      c.flag && 'hidden',
    ]
      .filter(Boolean)
      .join(' · ') || 'to use it tonight'
  );
}
