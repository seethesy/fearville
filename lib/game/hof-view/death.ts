// Storyteller and player controls for Horrors of Fearville.
import {
  type Game,
  type Field,
  type Option,
  type DeathItem,
  type Player,
} from '../types.ts';
import { healthy } from '../engine/shared.ts';
import { team } from '../rules/shared.ts';
import { preventedBy } from '../rules/death.ts';
import { willDeclare } from '../rules/vengeful.ts';
import {
  guardianFor,
  hunterTriggers,
  monsterFearOptions,
} from '../hof/death.ts';
import { jurorNotes } from '../hof/votes.ts';
import { isJester } from '../hof/jester.ts';
import { check, select, none } from './fields.ts';
export function hofDeathFields(
  g: Game,
  d: DeathItem,
  v: Player,
  ps: Option[],
  fields: Field[],
  notes: string[],
) {
  const guardian = !d.redirected ? guardianFor(g, v) : undefined;
  if (guardian) {
    fields.push(
      check('guardian', `Guardian ${guardian.name} dies in their place`, true),
    );
    notes.push(`${guardian.name} is ${v.name}’s Guardian.`);
  }
  // The Storyteller must pick these when the death happens; nothing is
  // preselected. Not required in the form while the death may not happen.
  const mustPick = !guardian && !preventedBy(g, d);
  if (hunterTriggers(g, v, d))
    fields.push(
      select(
        'hunterHaunt',
        'Hunter: the Haunt who also dies',
        none.concat(
          ps.filter((o) =>
            g.players.some(
              (q) => q.id === o.value && q.alive && team(q.role) === 'minion',
            ),
          ),
        ),
        '',
        mustPick,
      ),
    );
  const near = monsterFearOptions(g, v, d);
  if (near.length) {
    fields.push(
      select(
        'monsterFear',
        'Monster: living neighbor feared next night',
        none.concat(near.map((q) => ({ value: q.id, label: q.name }))),
        '',
        mustPick,
      ),
    );
    notes.push(
      `If ${v.name} dies, choose one of their living neighbors to be feared next night.`,
    );
  }
}
/** What else follows if this death happens. */
export function hofDeathNotes(
  g: Game,
  d: DeathItem,
  v: Player,
  notes: string[],
) {
  if (d.cause === 'execution' && isJester(v)) {
    notes.push(
      `If ${v.name} dies, the game ends at once and the Jester is the only winner.`,
    );
    return;
  }
  if (v.role === 'hag')
    notes.push('The Hag may then declare another player to die.');
  if (willDeclare(g, v))
    notes.push(
      `${v.name} is Vengeful and must then declare a player${d.night ? ' the next morning' : ' at once'}.`,
    );
  if (v.role === 'banshee' && d.cause === 'execution' && healthy(v))
    notes.push('An executed Banshee fears every Villager tonight.');
  for (const q of g.players.filter(
    (q) => q.role === 'executioner' && q.charge === v.id,
  ))
    if (d.cause === 'execution')
      notes.push(`${q.name} (Executioner) wins if this execution happens.`);
  if (d.cause === 'execution') notes.push(...jurorNotes(g, v));
}
