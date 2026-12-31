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
import { fearedVisits } from './feared-visits.ts';
import { actorOf, seats, works, type Task } from './shared.ts';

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
  // An Evil visit to the Body Double's player lands on the Body Double, and
  // one to Vayu where Vayu sends it.
  const lands = (q: Player) => rulesFor(g).redirect?.(g, p, t.role, q.id) ?? q;
  const truths: Record<string, TrueAnswer> = {};
  if (tell)
    for (const set of picksOf(g, picks)) {
      const truth = tell(set.map(lands));
      if (truth) truths[seatsKey(set.map((q) => q.seat))] = truth;
    }
  // A true answer may name someone who has left since.
  const { options = [] } = rest;
  if (rest.kind === 'names' || rest.kind === 'report')
    for (const id of Object.values(truths).flatMap((x) => x.values))
      if (!options.some((o) => o.value === id))
        options.push({ value: id, label: nameOf(g, id) });
  // A visit to one of these players fears the visitor before the answer.
  const fears = t.lesson ? [] : fearedVisits(g, p, t.role);
  const feared = !fears.length
    ? []
    : seats(g).flatMap((q) => {
        const by = fears.find((x) => x.target === lands(q).id)?.by;
        return by ? [{ seat: q.seat, by }] : [];
      });
  return {
    nothing: '',
    nothingLabel: '',
    counts: null,
    fields: [],
    truth: '',
    when: null,
    ...rest,
    options,
    fails: !works(g, t, p),
    fearedAt: feared.map((x) => x.seat),
    ...(feared.length && { fearedBy: feared[0].by }),
    truths: { ...truths, ...rest.truths },
  };
}
