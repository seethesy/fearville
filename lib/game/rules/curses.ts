import {
  CURSES,
  curseDef,
  type Game,
  type Player,
  type Command,
  type NightChoice,
} from '../types.ts';
import { requireThat, tell } from '../engine/shared.ts';
import type { SendResult } from '../engine/script.ts';
import { messageCard, roleAnswer } from '../message-card.ts';
import { team, clean, enforce, roleName } from './shared.ts';
import { curseOf, isScriptRole } from './identity.ts';
import { characterParts, hofCharacterText } from './setup.ts';
import { choiceSpec } from './choices.ts';
import { hmsTasks } from './tasks.ts';
export const curseLabel = (id: string) =>
  id === 'none' ? 'No curse' : (curseDef(id)?.name ?? id);
// Whether the Voodoo Doctor's curse takes hold: only on an uncursed
// Villager (the Detective's Sinful Villager counts as cursed).
export const hexable = (g: Game, q: Player) =>
  team(q.role) === 'townsfolk' && !curseOf(g, q);
// The curse list a Voodoo Doctor or Ill Omen picks from.
export const cursePick = () => ({
  label: 'Choose a curse',
  options: CURSES.map((k) => ({
    value: k.id,
    label: `${k.name} (${k.hidden ? 'hidden' : 'shown'})`,
  })),
});
// Checks a Voodoo Doctor or Ill Omen curse visit: the curse,
// whether it takes hold (only on an uncursed Villager, and only when the
// visitor is healthy) and a Fractured player's second role. The caller
// spends the ability and places the curse.
export function curseVisit(
  g: Game,
  target: Player,
  c: Command,
  choice: NightChoice | undefined,
  fine: boolean,
  who: string,
) {
  const curse = clean(c.curse) || choice?.pick || '';
  requireThat(curseDef(curse), 'Choose a curse.');
  enforce(
    !choice?.pick || curse === choice.pick,
    `The ${who} chose a different curse.`,
    c,
  );
  const takes = fine && hexable(g, target);
  const second = clean(c.fracturedRole);
  if (takes && curse === 'fractured') {
    requireThat(
      isScriptRole(g, second) &&
        team(second) === 'townsfolk' &&
        second !== target.role,
      `Choose a second Villager role for ${target.name} (Fractured).`,
    );
    enforce(
      !g.players.some((q) => q.role === second),
      'Choose an out-of-play Villager role.',
      c,
    );
  }
  const name = curseLabel(curse);
  const summary = takes
    ? `${who} curses ${target.name}: ${name}${curse === 'fractured' ? ` (second role: ${roleName(second)})` : ''}.`
    : `${who} visits ${target.name} with ${name}: no effect (${!fine ? `the ${who} is impaired` : team(target.role) !== 'townsfolk' ? 'not a Villager' : 'already cursed'}).`;
  return { takes, curse, second, summary };
}
// Places a Voodoo Doctor's or Ill Omen's curse. A shown curse
// tells its holder, with the same text as a curse placed at setup.
export function placeCurse(
  g: Game,
  q: Player,
  curse: string,
  second: string,
  now: number,
) {
  const k = curseDef(curse)!;
  q.curse = k.id;
  if (k.id === 'fractured') q.fractured = second;
  if (k.hidden) return;
  tell(
    g,
    q.id,
    `You are now cursed. ${hofCharacterText(g, q)}`,
    messageCard('You are now cursed', characterParts(q)),
    now,
  );
}
// After the Storyteller tells a Fractured player tonight's role, or the
// Medium wakes a dead player, open that role's night choice with its own
// timer. Both scripts (hmsTasks hands Horrors tables to hofTasks).
export function openRoleChoice(g: Game, p: Player, r: string, now: number) {
  const t = hmsTasks(g).find((t) => t.player === p.id && t.role === r);
  if (
    !t ||
    !choiceSpec(g, t) ||
    g.nightChoiceTasks?.some((x) => x.key === t.key)
  )
    return;
  // A changed role supersedes the old card for this seat. Keep the
  // submitted pick in the record, never apply it to the replacement.
  if (g.director && g.automatic?.plus)
    g.nightChoiceTasks = g.nightChoiceTasks?.filter((x) => x.player !== p.id);
  (g.nightChoiceTasks ??= []).push(t);
  (g.nightChoiceDeadlines ??= {})[t.key] =
    now + (g.timers.nightChoice ?? 60) * 1000;
}
// The Storyteller tells a Fractured player which of their two roles they
// have tonight, then their night choice opens. Both scripts.
// Returns the Storyteller summary.
export function resolveFractured(
  g: Game,
  p: Player,
  c: Command,
  now: number,
  send: SendResult,
) {
  const picked = clean(c.role);
  requireThat(
    p.curse === 'fractured' &&
      !!p.fractured &&
      [p.role, p.fractured].includes(picked),
    'Choose one of the Fractured player’s two roles.',
  );
  p.fracturedTonight = picked;
  send(`Tonight you have the ${roleName(picked)}.`, [
    roleAnswer(picked, 'Tonight you have the'),
  ]);
  openRoleChoice(g, p, picked, now);
  return `${p.name} has the ${roleName(picked)} tonight${picked === p.role ? ' (their dealt role)' : ' (not their dealt role: it works like fear)'}.`;
}
