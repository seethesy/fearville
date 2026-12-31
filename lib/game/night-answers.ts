// The answer a Storyteller settles for an information task: what is true,
// what may be said instead, and the words the command carries. Pure, so the
// server builds the data and the page works with it.
import { listed } from './listed.ts';
import type { Option } from './types/state.ts';

/** One answer: what is picked, and the Insomniac's second number. */
export type AnswerPick = { values: string[]; count?: string };
/**
 * The true answer for a set of picks. `open` marks one the Storyteller decides:
 * another answer is just as true, and this is only the suggested one.
 */
export type TrueAnswer = AnswerPick & { open?: true };

/** What the Storyteller's page needs to settle an answer. Host only. */
export type NightAnswer = {
  /** The player's ability fails, so what they are told may be false. */
  fails: boolean;
  /** Visiting one of these seats makes the player feared before the answer. */
  fearedAt: number[];
  /** What fears them there, as it follows "feared by". */
  fearedBy?: string;
  /**
   * choice: one of a few answers. number: a count. names: any of the players
   * or roles in `options`. report: names and a count. visits: who visited
   * whom, as `visitPair`s of the players in `options`. fields: the picks in
   * the task's own fields are the answer.
   */
  kind: 'choice' | 'number' | 'names' | 'report' | 'visits' | 'fields';
  /** What the answer says, as a label over its choices. */
  label: string;
  options: Option[];
  /** The names are sent as player ids, for a step that keeps them. */
  byId?: true;
  /** The word sent for an empty list of names. */
  nothing: string;
  /** What `nothing` means here, as a choice of its own. */
  nothingLabel: string;
  /** The report's count, as choices with their own label. */
  counts: { label: string; options: Option[] } | null;
  /** The true answer for the seats picked, by `seatsKey`. */
  truths: Record<string, TrueAnswer>;
  /** The fields that make up the answer, for `fields`. */
  fields: string[];
  /** What is true, in a sentence, for `fields`. */
  truth: string;
  /** Asked only while this field has this value. */
  when: { field: string; value: string } | null;
  /** The answer is to what this field picks, one of `values`: `truths` is
   * keyed by it, and without one there is no answer. */
  by?: { field: string; values: string[] };
  /** False where no false answer is suggested: the Storyteller picks it. */
  suggest?: false;
  /** Asked only of a player whose ability fails: the truth needs no answer. */
  failing?: true;
};

/** One key for a set of picked seats, whatever their order. */
export const seatsKey = (seats: readonly number[]) =>
  seats
    .slice()
    .sort((a, b) => a - b)
    .join('+');

const labelOf = (options: readonly Option[], value: string) =>
  options.find((o) => o.value === value)?.label ?? value;

/** The names of an answer in a row, or the word for none. */
export const namesOf = (a: NightAnswer, pick: AnswerPick) =>
  pick.values.map((v) => labelOf(a.options, v)).join(', ') || a.nothing;

/** One visit as the page sends it: "from>to". */
export const visitPair = (from: string, to: string) => `${from}>${to}`;
/** An answer's visits by visitor, in the order the players are offered. */
export const visitRows = (a: NightAnswer, pairs: readonly string[]) =>
  a.options
    .map((from) => ({
      from,
      to: a.options.filter((to) =>
        pairs.includes(visitPair(from.value, to.value)),
      ),
    }))
    .filter((row) => row.to.length);

/** The words the command carries for this answer, or '' while unsettled. */
export function answerText(a: NightAnswer, pick: AnswerPick | null): string {
  if (!pick) return '';
  if (a.kind === 'visits' || a.byId) return pick.values.join(';') || a.nothing;
  if (a.kind === 'names') return namesOf(a, pick);
  if (a.kind === 'report')
    return pick.count === undefined
      ? ''
      : `Visited by: ${namesOf(a, pick)}. Living neighbors who visited someone: ${pick.count}.`;
  return pick.values[0] ?? '';
}

/** The answer as the page says it: "Player 3, Player 5" or "Yes". */
export function answerLabel(a: NightAnswer, pick: AnswerPick): string {
  if (a.kind === 'visits')
    return (
      visitRows(a, pick.values)
        .map(
          (row) =>
            `${row.from.label} visited ${listed(row.to.map((o) => o.label))}`,
        )
        .join('; ') || 'Nobody visited anyone'
    );
  const names =
    a.kind === 'names' || a.kind === 'report'
      ? pick.values.map((v) => labelOf(a.options, v)).join(', ') ||
        a.nothingLabel
      : labelOf(a.options, pick.values[0] ?? '');
  return a.kind === 'report' && pick.count !== undefined
    ? `${names} · ${a.counts?.label}: ${pick.count}`
    : names;
}

/** Two answers that say the same, whatever order their names are in. */
export function sameAnswer(a: AnswerPick | null, b: AnswerPick | null) {
  if (!a || !b) return false;
  return (
    a.count === b.count &&
    a.values.length === b.values.length &&
    a.values.every((v) => b.values.includes(v))
  );
}

// The number next to the true one, or the first where nothing is true.
function otherNumber(options: readonly Option[], truth: string | undefined) {
  const numbers = options.filter((o) => /^\d+$/.test(o.value));
  const at = numbers.findIndex((o) => o.value === truth);
  return (numbers[at + 1] ?? numbers[at - 1] ?? numbers[0])?.value;
}

/**
 * A false answer to start from: the other one of two, or another number.
 * An answer that names a player, a role or a curse is never suggested, so
 * the Storyteller picks every name: a report starts with its count alone.
 */
export function suggestedAnswer(
  a: NightAnswer,
  truth: AnswerPick | undefined,
): AnswerPick | null {
  if (a.suggest === false) return null;
  if (a.kind === 'choice' && a.options.length === 2 && truth) {
    const other = a.options.find((o) => o.value !== truth.values[0]);
    return other ? { values: [other.value] } : null;
  }
  if (a.kind === 'number') {
    const value = otherNumber(a.options, truth?.values[0]);
    return value === undefined ? null : { values: [value] };
  }
  return null;
}

/** The report's false count to start from; its names are never suggested. */
export const suggestedCount = (a: NightAnswer, truth: AnswerPick | undefined) =>
  a.counts ? otherNumber(a.counts.options, truth?.count) : undefined;
