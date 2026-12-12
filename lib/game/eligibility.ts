// FEAR-65: eligibility of the choices in Storyteller pickers.
//
// Every option a Storyteller picker offers carries its eligibility, built on
// the server from the same rule functions the engine checks, so the client
// never repeats a rule:
//   - eligible: no flags.
//   - soft rule (an `enforce` check): `disabled`, `soft` and a `reason`.
//     Ticking "Override standard rules" makes it choosable; the reason stays.
//   - hard rule (a `requireThat` check, or impossible): `disabled` and a
//     `reason`, never choosable, even with the override.
// An enabled option may still carry a `reason` as a note (for example "In
// play: Mara. Choosing it swaps their characters.").
//
// The engine rejects a pick with `checkPick`, so the rejection says exactly
// what the greyed-out option said.
import type { Command, Option } from './types.ts';
import { requireThat, enforce } from './engine/shared.ts';

/** Why a choice is not allowed, or null when it is. */
export type Verdict = { reason: string; soft?: boolean } | null;

/** An impossible choice, or one a `requireThat` check refuses. */
export const hardRule = (reason: string): Verdict => ({ reason });
/** A choice a standard rule refuses; the Storyteller override allows it. */
export const softRule = (reason: string): Verdict => ({ reason, soft: true });

/** The option with its verdict applied. */
export function withVerdict(option: Option, verdict: Verdict): Option {
  if (!verdict) return option;
  return {
    ...option,
    disabled: true,
    reason: verdict.reason,
    ...(verdict.soft ? { soft: true } : {}),
  };
}

/** Options for a picker: one per item, each with its verdict applied. */
export function eligibleOptions<T>(
  items: readonly T[],
  option: (item: T) => Option,
  verdict: (item: T) => Verdict,
): Option[] {
  return items.map((item) => withVerdict(option(item), verdict(item)));
}

/** Whether a picker may choose this option, given the form's override. */
export const choosable = (option: Option, override: boolean) =>
  !option.disabled || (!!option.soft && override);

/**
 * Reject a pick the way its option said: a hard rule always, a soft rule
 * unless the command carries the Storyteller override.
 */
export function checkPick(verdict: Verdict, c: Command) {
  if (!verdict) return;
  if (verdict.soft) enforce(false, verdict.reason, c);
  else requireThat(false, verdict.reason);
}
