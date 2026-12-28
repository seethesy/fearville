// What public evidence would have changed about the clue the AI Storyteller
// is about to give, without changing it. For offline study only: it reads
// a game and its state, returns figures and is never called at a live table.
import {
  clueChoice,
  obligation,
  SCORED,
  type DirectorState,
} from '../storyteller/director.ts';
import {
  categoryOf,
  type OpportunityCategory,
} from '../storyteller/opportunities.ts';
import { healthy } from '../engine.ts';
import type { Game } from '../types.ts';
import type { Projection } from './graph.ts';
import { lean, type Lean } from './lean.ts';

/** One clue choice, as the mechanics make it and as evidence would. */
export type Scene = {
  task: string;
  category: OpportunityCategory;
  /** Impaired: the answer follows the neutral rule and is never weighed. */
  impaired: boolean;
  /** Legal, truthful clues. */
  options: number;
  /** Seats the table was divided about. */
  contested: number;
  lean: Lean;
};

/** The scene the server is about to decide, or null when it decides none. */
export function sceneOf(
  g: Game,
  d: DirectorState,
  evidence: Projection | null,
  now: number,
): Scene | null {
  const o = obligation(g, now);
  if (o.kind !== 'step' || o.owed.kind !== 'night-task') return null;
  const { task } = o.owed;
  if (!SCORED.includes(task.role)) return null;
  const me = g.players.find((p) => p.id === task.player);
  const impaired = !me || !healthy(me);
  const none: Lean = {
    baseline: null,
    selected: null,
    why: 'no-options',
    pool: [],
  };
  const scene = {
    task: task.key,
    category: categoryOf(g, task.role),
    impaired,
    contested: evidence?.controversies.length ?? 0,
  };
  if (impaired) return { ...scene, options: 0, lean: none };
  const choice = clueChoice(g, d, task.key);
  const about = new Map(
    choice.options.candidates.map((c) => [c.id, c.proposition.seats]),
  );
  return {
    ...scene,
    options: choice.options.candidates.length,
    lean: choice.ranking
      ? lean(
          choice.ranking,
          choice.picked,
          choice.budgetLeft,
          (id) => about.get(id) ?? [],
          evidence,
        )
      : { ...none, baseline: choice.picked, selected: choice.picked },
  };
}
