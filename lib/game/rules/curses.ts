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
import { hardRule, type Verdict } from '../eligibility.ts';
import { abilityHints, messageCard, roleAnswer } from '../message-card.ts';
import { keepStartInformation } from '../introductions.ts';
import { team, clean, enforce, roleName } from './shared.ts';
import { curseOf, isScriptRole, nextRole } from './identity.ts';
import { characterParts, hofCharacterText } from './setup.ts';
import { choiceSpec } from './choices.ts';
import { hmsTasks } from './tasks.ts';
export const curseLabel = (id: string) =>
  id === 'none' ? 'No curse' : (curseDef(id)?.name ?? id);
// Whether the Voodoo Doctor's curse takes hold: only on an uncursed
// Villager (the Detective's Sinful Villager counts as cursed).
export const hexable = (g: Game, q: Player) =>
  team(q.role) === 'townsfolk' && !curseOf(g, q);
/** Whether the Voodoo Doctor may choose them: a living Villager with no curse. */
export const cursable = (g: Game, q: Player) =>
  q.publicAlive && !q.departed && hexable(g, q);
/** Why the Voodoo Doctor can't choose them, in the Storyteller's words. */
export const curseTargetVerdict = (g: Game, q: Player): Verdict =>
  cursable(g, q)
    ? null
    : hardRule(
        `${q.name} ${team(q.role) === 'townsfolk' ? 'is already cursed' : 'is not a Villager'}. The Voodoo Doctor curses a living Villager with no curse.`,
      );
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
// A role a player gains during the night opens its own night choice: a dead
// player the Medium wakes, until `deadline`, and at a table the server runs a
// Fractured player told tonight's role late, for a whole night choice. At a
// Storyteller's table a role gained once the choices are over opens nothing:
// nobody waits for a late choice, and the Storyteller makes it. Both scripts
// (hmsTasks hands Horrors tables to hofTasks).
export function openRoleChoice(
  g: Game,
  p: Player,
  r: string,
  now: number,
  deadline?: number,
) {
  if (deadline === undefined && !g.director) return;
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
    deadline ?? now + (g.timers.nightChoice ?? 60) * 1000;
}
const MEDIUMS = ['hofmedium', 'medium'];
/**
 * Fractured players whose role for the coming night the Storyteller picks as
 * it starts: the living, and a dead one a Medium in play may wake.
 */
export const fracturedPlayers = (g: Game) =>
  g.players.filter(
    (p) =>
      p.curse === 'fractured' &&
      p.fractured &&
      !p.departed &&
      (p.alive || mayBeWoken(g, p)),
  );
/** Whether a living Medium could give this dead player tonight back. */
export const mayBeWoken = (g: Game, dead: Player) =>
  g.players.some(
    (p) =>
      p !== dead &&
      p.alive &&
      !p.departed &&
      [p.role, p.fractured ?? ''].some(
        (r) => r === 'hofmedium' || (r === 'medium' && !p.used),
      ),
  );
/** The Medium's choice is final: whoever it reaches is woken at once. */
export const finalChoice = (r: string) => MEDIUMS.includes(r);
/** Keeps the picks a command carries, one `fractured_<player>` for each. */
export function takeNextRoles(g: Game, c: Command) {
  for (const p of fracturedPlayers(g)) {
    const picked = clean(c['fractured_' + p.id]);
    if (!picked) continue;
    requireThat(
      [p.role, p.fractured].includes(picked),
      'Choose one of the Fractured player’s two roles.',
    );
    p.fracturedNext = picked;
  }
}
/** Whose role for the coming night is still to pick, or '' when nobody's. */
export function missingNextRoles(g: Game) {
  const names = fracturedPlayers(g)
    .filter((p) => !nextRole(p))
    .map((p) => p.name);
  return names.length
    ? `Pick tonight’s role for ${names.join(' and ')} (Fractured) first.`
    : '';
}
/**
 * A Fractured player has the role picked for tonight, and is told so. Their
 * step of the night is done with it.
 */
export function giveNextRole(g: Game, p: Player, now: number) {
  const picked = nextRole(p);
  if (!picked) return false;
  const key = 'fractured:' + p.id;
  p.fracturedTonight = picked;
  delete p.fracturedNext;
  const text = `Tonight you have the ${roleName(picked)}.`;
  tell(
    g,
    p.id,
    text,
    messageCard(
      `Night ${g.night}`,
      [roleAnswer(picked, 'Tonight you have the')],
      abilityHints('fractured'),
    ),
    now,
  );
  keepStartInformation(g, p.id, key, text);
  g.done.push(key);
  (g.nightResults ??= {})[key] = { answer: roleName(picked) };
  return true;
}
// The Storyteller tells a Fractured player which of their two roles they
// have tonight: one who became Fractured, or whose pick went missing, once
// the night had begun. Both scripts. Returns the Storyteller summary.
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
