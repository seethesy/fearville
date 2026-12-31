// Which of the Celestials' own night tasks the app may finish by itself.
import type { Game, Player } from '../types.ts';
import type { NightFields } from '../rules/settled.ts';
import { works, type Task } from '../rules/shared.ts';
import { questionKey } from '../oracle.ts';
import { tonightsQuestions } from './oracle.ts';
import { trueAnswer } from './oracle-bank.ts';
import { holdersOf, namedRoles } from './prophet.ts';
import { listTask } from './vayu.ts';

/** False when something about the task is the Storyteller's to decide, and
 * undefined where the shared rules say. */
export function celestialSettled(
  g: Game,
  t: Task,
  p: Player,
  fields: NightFields,
): boolean | undefined {
  switch (t.role) {
    // What the list of an impaired Vayu shows is the Storyteller's to pick.
    case 'vayu':
      return t.key !== listTask(p);
    // With several right guesses, which one they learn is a decision; so is
    // naming an Amnesiac's own role.
    case 'prophet': {
      const right = holdersOf(g, namedRoles(g.nightChoices?.[t.key]));
      return works(g, t, p) && right.length < 2 && right[0]?.id !== p.id;
    }
    // What a failed visit seems to bring is the Storyteller's to pick. With no
    // visit nothing about the step can fail.
    case 'wukong':
      return works(g, t, p) || !fields.target;
    // Whether a Sinful Villager counts as the Horror is a decision.
    case 'oracle': {
      const asked = tonightsQuestions(g, p).find(
        (q) => questionKey(q) === fields.question,
      );
      return works(g, t, p) && !!asked && !!trueAnswer(g, p, asked);
    }
  }
}
