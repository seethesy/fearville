// Abilities a player uses by confirming, with nobody to choose: the Prophet,
// the Quasar and the Nova.
import type { Command } from '../types.ts';
import type { ResolveAbilityContext } from '../engine/script.ts';
import { clean, enforce } from '../rules/shared.ts';

/**
 * Whether the ability is used tonight. The player's own answer decides; the
 * Storyteller records it only where there is none.
 */
export function usedTonight(
  c: Command,
  context: ResolveAbilityContext,
  role: string,
) {
  const answer = clean(c.invoke);
  const chose = context.choice ? !context.choice.pass : undefined;
  const used = answer ? answer === 'yes' : !!chose;
  enforce(
    chose === undefined || used === chose,
    chose ? `The ${role} used their ability.` : `The ${role} passed.`,
    c,
  );
  return used;
}
