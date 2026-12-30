// What the Storyteller's page needs to settle an information task's answer:
// the true one for every pick, and what may be said instead. Host only.
import { rulesFor } from '../engine/script.ts';
import { nameOf } from '../engine/shared.ts';
import type { Game, Option, Player } from '../types.ts';
import {
  seatsKey,
  type NightAnswer,
  type TrueAnswer,
} from '../night-answers.ts';
import {
  actorOf,
  hms,
  isGood,
  ok,
  seats,
  ST,
  TARGETING,
  type Task,
} from './shared.ts';

/** What a script says about one role's answer. */
export type AnswerParts = Pick<NightAnswer, 'kind' | 'label'> &
  Partial<NightAnswer> & {
    /** How many picked players the true answer depends on. */
    picks?: 0 | 1 | 2;
    /** The true answer, given where the visits land; null where none is. */
    tell?: (landed: Player[]) => TrueAnswer | null;
  };

/** The seated players, as choices for an answer that names some of them. */
export const seatedOptions = (g: Game): Option[] =>
  seats(g).map((p) => ({ value: p.id, label: p.name }));

/** 1 to `most`, or from 0, as choices. */
export const numberOptions = (most: number, least = 1): Option[] =>
  Array.from({ length: Math.max(0, most - least + 1) }, (_, i) => ({
    value: String(least + i),
    label: String(least + i),
  }));

// The sets of players a task's picks can be: nobody, each player or each two.
function picksOf(g: Game, picks: 0 | 1 | 2): Player[][] {
  const all = seats(g);
  if (picks === 0) return [[]];
  if (picks === 1) return all.map((p) => [p]);
  return all.flatMap((a, i) => all.slice(i + 1).map((b) => [a, b]));
}

/** The answer data for a task, or null for a task that tells nothing. */
export function nightAnswer(g: Game, t: Task): NightAnswer | null {
  if (!t.player) return null;
  const p = actorOf(g, t.player);
  const parts = rulesFor(g).nightAnswer?.(g, t, p);
  if (!parts) return null;
  const { picks = 0, tell, ...rest } = parts;
  const truths: Record<string, TrueAnswer> = {};
  if (tell)
    for (const set of picksOf(g, picks)) {
      // An Evil visit to the Body Double's player lands on the Body Double.
      const truth = tell(
        set.map((q) => rulesFor(g).redirect?.(g, p, t.role, q.id) ?? q),
      );
      if (truth) truths[seatsKey(set.map((q) => q.seat))] = truth;
    }
  // A true answer may name someone who has left since.
  const { options = [] } = rest;
  if (rest.kind === 'names' || rest.kind === 'report')
    for (const id of Object.values(truths).flatMap((x) => x.values))
      if (!options.some((o) => o.value === id))
        options.push({ value: id, label: nameOf(g, id) });
  // A Good visitor to the Black Hole's player is feared before the answer.
  const hole = hms(g).blackhole;
  const feared =
    hole?.night === g.night &&
    p.id !== ST &&
    TARGETING.includes(t.role) &&
    isGood(p)
      ? g.players.find((q) => q.id === hole.target)?.seat
      : undefined;
  return {
    nothing: '',
    nothingLabel: '',
    counts: null,
    fields: [],
    truth: '',
    when: null,
    ...rest,
    options,
    fails: !ok(p),
    fearedAt: feared === undefined ? [] : [feared],
    truths: { ...truths, ...rest.truths },
  };
}
