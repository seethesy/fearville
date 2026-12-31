// Which players a night ability may choose, as the Storyteller's pickers say
// it: the players the rules allow are offered, and every other one carries
// the reason.
import type { Game, Player } from '../types.ts';
import { hardRule, softRule, type Verdict } from '../eligibility.ts';
import type { ChoiceSpec } from './choices.ts';
import { curseTargetVerdict } from './curses.ts';
import { hms, targetLifeVerdict, type Task } from './shared.ts';

// Abilities the engine refuses to turn on their own holder, whatever the
// Storyteller says.
const NEVER_SELF = [
  'doctor',
  'judge',
  'bodydouble',
  'hofmedium',
  'eclipse',
  'wukong',
];
// Abilities that reach only players who were dead as the night began.
const DEAD_AT_DUSK = [
  'medium',
  'gravedigger',
  'priest',
  'necromancer',
  'loki',
  'hofmedium',
  'mortician',
];

/** Why the ability of `t` can't choose `q`, or null. */
export function pickVerdict(
  g: Game,
  t: Task,
  q: Player,
  spec: ChoiceSpec | null,
): Verdict {
  const life = targetLifeVerdict(t.role, q);
  // The Storyteller chooses for the Psychic, so no choice of theirs says it.
  if (t.role === 'psychic' && q.id === t.player)
    return hardRule(`${q.name} can’t choose themselves.`);
  if (life || !spec) return life;
  if (t.role === 'hexer')
    return g.nightChoices?.[t.key]?.target === q.id
      ? null
      : curseTargetVerdict(g, q);
  if (DEAD_AT_DUSK.includes(t.role) && !hms(g).nightStartDead.includes(q.id))
    return softRule(`${q.name} was not dead when the night began.`);
  if (spec.eligible(q)) return null;
  if (q.id === t.player)
    return (NEVER_SELF.includes(t.role) ? hardRule : softRule)(
      `${q.name} can’t choose themselves.`,
    );
  if (t.role === 'sunspot')
    return softRule(`${q.name} is not a living neighbor.`);
  if (t.role === 'grimreaper') return softRule(`${q.name} is already marked.`);
  if (t.role === 'nightmare')
    return softRule(`${q.name} is the player the visit is taken from.`);
  return softRule(`This ability doesn’t choose ${q.name}.`);
}
