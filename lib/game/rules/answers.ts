// What an information task tells its player.
//
// A player whose ability works is told the truth, so an answer left empty
// means the truth. A player whose ability fails may be told something false:
// the Storyteller settles every word of it, and an empty answer is refused,
// so nothing false or true reaches them by accident. A table the server runs
// settles it by its own policy, where an empty answer is a decision to tell
// the truth.
import type { Command, Game, Player } from '../types.ts';
import { requireThat } from '../engine/shared.ts';
import { clean, enforce, ST } from './shared.ts';

/** Whether an empty answer means the truth, or must be settled first. */
const mustSettle = (g: Game, p: Player, fine: boolean) =>
  !fine && p.id !== ST && !g.director;

/** Refuses an answer left empty for a player whose ability fails. */
export function requireSettled(
  g: Game,
  p: Player,
  fine: boolean,
  given: string,
) {
  requireThat(
    given || !mustSettle(g, p, fine),
    `${p.name}’s ability fails tonight. Choose what to tell them.`,
  );
}

export type AnswerRule = {
  /** The true answer. */
  truth: string;
  /** Why a working ability may not be told anything else. */
  differs: string;
  /** The word that stands for an empty list, such as "nobody". */
  nothing?: string;
  /** The truth cannot be worked out here, so any answer is allowed. */
  open?: boolean;
};

/**
 * The answer to send: the Storyteller's, else the truth. A working ability
 * is told the truth unless the Storyteller overrides it.
 */
export function settledAnswer(
  g: Game,
  p: Player,
  fine: boolean,
  c: Command,
  rule: AnswerRule,
): string {
  const raw = clean(c.info, 2000);
  requireSettled(g, p, fine, raw);
  const given =
    rule.nothing && raw === rule.nothing && rule.truth !== raw
      ? ''
      : raw || rule.truth;
  enforce(!fine || !!rule.open || given === rule.truth, rule.differs, c);
  return given;
}
