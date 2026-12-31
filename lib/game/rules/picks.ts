// Which players and roles the Storyteller may pick in the setup picks form,
// and why not. The view greys out ineligible options with these
// reasons (lib/game/view/host.ts), the dialog re-checks picks that depend on
// other picks in the same form (pickConflict, via lib/game/choices.ts), and
// the start command rejects a pick with the same text (hofCheckPicks in
// setup.ts).
//
// Hard rules (never choosable): a curse or the Sinful Villager on a
// non-Villager, two curses on one player, an Executioner or Guardian naming
// themself, an Executioner naming the Jester, a Fractured second role that is
// in play or not a Villager.
// Soft rules (the override allows them): the Horror as an Executioner's target
// or Guardian's ward, and a cursed Sinful Villager.
//
// This module stays light (types and pure helpers only) because the table
// dialog imports pickConflict; the start command's checks are in setup.ts.
import {
  CURSE_PICKS,
  scriptRoles,
  role,
  type Game,
  type Player,
} from '../types.ts';
import { clean } from '../engine/shared.ts';
import { chargeKind, needsVillager } from './charges.ts';
import { hardRule, softRule, type Verdict } from '../eligibility.ts';

const team = (id: string) => role(id)?.team ?? '';

const ONE: Record<string, string> = {
  townsfolk: 'a Villager',
  outsider: 'a Fool',
  traveler: 'a Traveler',
  minion: 'a Haunt',
  demon: 'the Horror',
};
/** "Mara is a Haunt." or "Mara has no character yet." */
export const teamText = (p: Player) =>
  ONE[team(p.role)]
    ? `${p.name} is ${ONE[team(p.role)]}.`
    : `${p.name} has no character yet.`;

/** A curse goes on a Villager. */
export const curseVerdict = (p: Player): Verdict =>
  team(p.role) === 'townsfolk'
    ? null
    : hardRule(`Only Villagers can be cursed. ${teamText(p)}`);

/** The Detective's Sinful Villager is a Villager. */
export const sinfulVerdict = (p: Player): Verdict =>
  team(p.role) === 'townsfolk'
    ? null
    : hardRule(`Only Villagers can be the Sinful Villager. ${teamText(p)}`);

/**
 * The player an Executioner (target), Guardian (ward), Guardian Angel (ward:
 * another Villager) or Star-crossed (lover: another Villager) is given.
 */
export function chargeVerdict(holder: Player, p: Player): Verdict {
  if (needsVillager(holder.role)) {
    const kind = chargeKind(holder.role);
    const name = role(holder.role)!.name;
    if (p.id === holder.id)
      return hardRule(
        `${holder.name} is the ${name} and can’t be their own ${kind}.`,
      );
    return team(p.role) === 'townsfolk'
      ? null
      : hardRule(`The ${name}’s ${kind} is a Villager. ${teamText(p)}`);
  }
  const executioner = holder.role === 'executioner';
  const kind = executioner ? 'target' : 'ward';
  if (p.id === holder.id)
    return hardRule(
      `${holder.name} is the ${executioner ? 'Executioner' : 'Guardian'} and can’t be their own ${kind}.`,
    );
  if (executioner && p.role === 'jester')
    return hardRule(
      `${p.name} is the Jester, who wins alone if executed. The Executioner’s target is never the Jester.`,
    );
  if (team(p.role) === 'demon')
    return softRule(
      `${p.name} is the Horror. The ${executioner ? 'Executioner’s target' : 'Guardian’s ward'} is never the Horror.`,
    );
  return null;
}

/** The Fractured player's second role: an out-of-play Villager. */
export function fracturedRoleVerdict(g: Game, id: string): Verdict {
  if (
    team(id) !== 'townsfolk' ||
    !scriptRoles(g.script).some((r) => r.id === id)
  )
    return hardRule(
      `${role(id)?.name ?? 'That role'} is not a Villager on this script.`,
    );
  const holder = g.players.find((p) => p.role === id);
  if (holder)
    return hardRule(
      `In play: ${holder.name}. The second role is an out-of-play Villager.`,
    );
  return null;
}

/**
 * Rules between picks of the same form: one curse per player, and an uncursed
 * Sinful Villager. `values` are the form's current values (curse_<id>,
 * redHerring); `name` is the picked player's name.
 */
export function pickConflict(
  key: string,
  value: string,
  name: string,
  values: Record<string, unknown>,
): Verdict {
  if (!value) return null;
  const curseOn = CURSE_PICKS.find(
    (k) => key !== k.key && clean(values[k.key]) === value,
  )?.curse;
  if (key.startsWith('curse_')) {
    if (curseOn)
      return hardRule(
        `${name} already carries the ${curseOn.name} curse. Each Villager carries at most one.`,
      );
    if (clean(values.redHerring) === value)
      return softRule(`${name} is already the Detective’s Sinful Villager.`);
  }
  if (key === 'redHerring' && curseOn)
    return softRule(
      `${name} carries the ${curseOn.name} curse. The Sinful Villager is uncursed.`,
    );
  return null;
}
