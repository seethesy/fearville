// The Oracle's step on the Storyteller's page, and the questions they approve
// before a night.
import type { Field, Game, NightChoice, Player } from '../types.ts';
import { nameOf } from '../engine/shared.ts';
import type { AnswerParts } from '../rules/night-answer.ts';
import { isSinful } from '../rules/identity.ts';
import { NO_QUESTION, questionKey, questionText } from '../oracle.ts';
import { questionsFor } from '../hms/oracle.ts';
import type { Task } from '../rules/shared.ts';
import { trueAnswer } from '../hms/oracle-bank.ts';
import { none, select } from './fields.ts';

export function oracleFields(
  g: Game,
  t: Task,
  p: Player,
  choice: NightChoice | null | undefined,
  fields: Field[],
  notes: string[],
) {
  const questions = questionsFor(g, t, p);
  const words = (q: (typeof questions)[number]) =>
    questionText(q, (id) => nameOf(g, id));
  fields.push(
    select(
      'question',
      t.from ? 'The question they get an answer to' : 'The question they ask',
      [
        ...(t.from ? none : []),
        ...questions.map((q) => ({ value: questionKey(q), label: words(q) })),
        ...(t.from
          ? []
          : [{ value: NO_QUESTION, label: 'No question: they learn nothing' }]),
      ],
      choice?.pick ?? (t.from ? '' : NO_QUESTION),
      !!t.from,
    ),
  );
  const sinful = g.players.filter((q) => isSinful(g, q)).map((q) => q.name);
  for (const q of questions)
    if (!trueAnswer(g, p, q))
      notes.push(
        `“${words(q)}” ${sinful.join(' and ')} is Sinful: you decide whether they count as the Horror.`,
      );
}

export function oracleAnswer(g: Game, t: Task, p: Player): AnswerParts {
  const questions = questionsFor(g, t, p);
  return {
    kind: 'choice',
    label: 'The answer',
    options: ['Yes', 'No'].map((value) => ({ value, label: value })),
    by: { field: 'question', values: questions.map(questionKey) },
    suggest: false,
    truths: Object.fromEntries(
      questions.flatMap((q) => {
        const truth = trueAnswer(g, p, q);
        return truth ? [[questionKey(q), { values: [truth] }]] : [];
      }),
    ),
  };
}
