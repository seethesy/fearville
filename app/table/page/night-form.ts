// What the open night task asks the Storyteller for, what stands in each
// field now, what is still missing and the command one press sends. Pure: the
// page keeps only what the Storyteller changed (`NightDraft`), and everything
// else follows the server's view, so a choice the player sends fills in at
// once.
import { eligibleField } from '../../../lib/game/choices.ts';
import { choosable } from '../../../lib/game/eligibility.ts';
import {
  answerLabel,
  answerText,
  sameAnswer,
  seatsKey,
  suggestedAnswer,
  suggestedCount,
  type AnswerPick,
  type NightAnswer,
} from '../../../lib/game/night-answers.ts';
import type { Control, Field, Option } from '../../../lib/game/types.ts';
import type { GameView } from '../../../lib/game/view.ts';
import type { Guess } from '../../../components/night-choice/guesses.tsx';
import type { Values } from './fields.tsx';
import { controlValues } from './pending.ts';

/** An answer in the making: no names yet is not the same as nobody. */
export type AnswerDraft = { values: string[] | null; count?: string };

/** What the Storyteller changed on one task. */
export type NightDraft = {
  values: Values;
  /** Nobody is chosen tonight, for an ability that may be kept. */
  passed?: boolean;
  /** The guesses as the Storyteller changed them. */
  guesses?: Guess[];
  /** Their answer, for one set of picks: other picks have another truth. */
  answer?: AnswerDraft & { for: string };
};
export const NO_DRAFT: NightDraft = { values: {} };

export type NightStep = NonNullable<GameView['nightConfirmation']>;

/** The answer section of a task that tells its player something. */
export type AnswerForm = {
  spec: NightAnswer;
  /** The player's ability fails, so the answer may be false. */
  unwell: boolean;
  /** Visiting a player whose visitors are feared is what makes it fail. */
  byVisit: boolean;
  /** The true answer in words, or '' where none can be worked out. */
  truth: string;
  told: AnswerDraft;
  /** The false answer it started from was the app's, not theirs. */
  suggested: boolean;
  /** Something other than the truth, for a player whose ability works. */
  differs: boolean;
  /** The truth, for a player whose ability fails. */
  honest: boolean;
  /** The suggested answer in words, where another is just as true and the
   * Storyteller decides; else ''. */
  open: string;
  /** Which picks this answer belongs to. */
  for: string;
};

export type NightForm = {
  values: Values;
  override: boolean;
  /** The players the ability chooses, as one group of tiles. */
  picks: { most: number; least: number; options: Option[] } | null;
  picked: string[];
  mayPass: boolean;
  passed: boolean;
  /** The player chose something else than what stands here. */
  overruled: boolean;
  /** Rows of a player and a role, any number of them. */
  guesses: { rows: Guess[]; options: Option[] } | null;
  /** Every other field, as the rules and the other fields leave it. */
  fields: Field[];
  /** The fields that make up the answer, where it has fields of its own. */
  told: Field[];
  answer: AnswerForm | null;
  /** What has to be settled first, and beside which part it belongs. */
  missing: { at: 'picks' | 'fields' | 'answer'; text: string } | null;
  payload: Record<string, unknown>;
};

const PICKS = ['target', 'target2', 'target3'];
// Fields that mean something only beside another field's value.
const ONLY_WITH: Record<string, (v: Values, fields: Field[]) => boolean> = {
  fracturedRole: (v) => v.curse === 'fractured',
  learnplayer: (v) => !!v.learn && v.learn !== 'none',
};
// What stands with no visit too: whom the ability reaches without one, and the
// ability Wukong uses in place of it.
const BESIDE = /^(also_|use$)/;
// Roles named alone wait for the ability to be used.
const GUESSED_ROLE = /^g\d+role$/;

/** The guesses of a player and a role, each two fields of the step. */
function guessForm(
  control: Control,
  draft: NightDraft,
): { rows: Guess[]; options: Option[]; keys: string[] } | null {
  const players = control.fields.filter((f) => /^g\d+player$/.test(f.key));
  if (!players.length) return null;
  const valueOf = (key: string) =>
    String(control.fields.find((f) => f.key === key)?.value ?? '');
  return {
    rows:
      draft.guesses ??
      players.map((f) => ({
        player: String(f.value ?? ''),
        role: valueOf(f.key.replace('player', 'role')),
      })),
    options: (players[0].options ?? []).filter((o) => o.value),
    keys: players.flatMap((f) => [f.key, f.key.replace('player', 'role')]),
  };
}
export const OVERRIDE = 'Turn on “Override the rules” to do it anyway.';

/** The players a field offers, when that is all it offers. */
export function playerOptions(field: Field, game: Pick<GameView, 'players'>) {
  const options = (field.options ?? []).filter((o) => o.value);
  return options.length &&
    options.every((o) => game.players.some((p) => p.id === o.value))
    ? options
    : null;
}

const several = (n: number) => (n === 1 ? 'a player' : `${n} players`);

/** The Storyteller's draft with these players chosen, in this order. */
export const withPicks = (
  draft: NightDraft,
  ids: string[],
  keys: string[] = PICKS,
): NightDraft => ({
  ...draft,
  passed: false,
  values: {
    ...draft.values,
    ...Object.fromEntries(keys.map((key, i) => [key, ids[i] ?? ''])),
  },
});

/** The Storyteller's draft with the player's own choice back in place. */
export const withTheirs = (draft: NightDraft): NightDraft => ({
  ...draft,
  passed: undefined,
  values: Object.fromEntries(
    Object.entries(draft.values).filter(([key]) => !PICKS.includes(key)),
  ),
});

export function nightForm(
  game: GameView,
  control: Control,
  step: NightStep,
  draft: NightDraft,
): NightForm {
  const spec = step.answer ?? null;
  const own = spec?.kind === 'fields' ? spec.fields : [];
  const values: Values = { ...controlValues(control), ...draft.values };
  const override = values.override === true;
  const guesses = guessForm(control, draft);
  const shown = (f: Field) =>
    GUESSED_ROLE.test(f.key)
      ? values.invoke !== 'no'
      : (ONLY_WITH[f.key]?.(values, control.fields) ?? true);

  // The players the ability chooses. The Storyteller's own pick goes when the
  // rules no longer allow it; the player's stays and says why it cannot be.
  const pickFields = control.fields.filter(
    (f) => PICKS.includes(f.key) && !own.includes(f.key),
  );
  const options = (pickFields[0]?.options ?? []).filter((o) => o.value);
  const mayPass = !!step.mayPass && pickFields.length > 0;
  const sent = pickFields.map((f) => String(f.value ?? '')).filter(Boolean);
  // A choice may leave the visit out without passing.
  const stays = !!step.choice && !sent.length;
  const passed = mayPass && (draft.passed ?? stays);
  const touched =
    draft.passed !== undefined || pickFields.some((f) => f.key in draft.values);
  const optionOf = (id: string) => options.find((o) => o.value === id);
  const chosen = pickFields.map((f) => String(values[f.key] ?? ''));
  const picked = passed
    ? []
    : chosen.filter((id) => {
        const o = optionOf(id);
        return !!id && (!touched || (!!o && choosable(o, override)));
      });
  const overruled =
    !!step.choice &&
    touched &&
    (passed !== stays ||
      sent.length !== picked.length ||
      sent.some((id) => !picked.includes(id)));

  // Every other field, with only the choices the rest of the form leaves it.
  const settle = (f: Field): Field => {
    const field = eligibleField(f, control, values, game);
    const option = field.options?.find(
      (o) => o.value === String(values[f.key] ?? ''),
    );
    if (
      field.options &&
      values[f.key] &&
      !(option && choosable(option, override))
    )
      values[f.key] = '';
    return field;
  };
  const fields = control.fields
    .filter(
      (f) =>
        (!passed || BESIDE.test(f.key)) &&
        f.type !== 'hidden' &&
        f.key !== 'override' &&
        !(f.key === 'info' && spec && spec.kind !== 'fields') &&
        !pickFields.includes(f) &&
        !guesses?.keys.includes(f.key) &&
        !own.includes(f.key),
    )
    .map(settle)
    .filter(shown);
  const told = control.fields
    .filter((f) => own.includes(f.key))
    .map(settle)
    .filter(shown);

  const least = step.mayPickFewer ? 1 : pickFields.length;
  const enough = passed || picked.length >= least;
  const asked =
    spec &&
    !passed &&
    enough &&
    (!spec.when || String(values[spec.when.field]) === spec.when.value) &&
    (!spec.by || spec.by.values.includes(String(values[spec.by.field])))
      ? answerForm(game, spec, picked, values, draft)
      : null;
  const answer = asked?.unwell || !spec?.failing ? asked : null;

  const blocked = picked
    .map(optionOf)
    .find((o) => o && !choosable(o, override));
  const missing = ((): NightForm['missing'] => {
    if (!enough)
      return {
        at: 'picks',
        text: `Choose ${step.mayPickFewer ? 'at least one player' : several(pickFields.length)}${mayPass ? ', or nobody tonight' : ''}.`,
      };
    if (blocked)
      return {
        at: 'picks',
        text: [blocked.reason, blocked.soft && OVERRIDE]
          .filter(Boolean)
          .join(' '),
      };
    if (guesses?.rows.some((x) => !x.player !== !x.role))
      return { at: 'fields', text: 'Complete each guess, or remove it.' };
    const empty = fields.find((f) => needed(f) && !values[f.key]);
    if (empty) return { at: 'fields', text: `Choose: ${empty.label}.` };
    if (!answer) return null;
    const words = `Choose what to tell ${step.playerName}.`;
    if (
      answer.spec.kind === 'fields'
        ? told.some((f) => !values[f.key])
        : !settledPick(answer)
    )
      return { at: 'answer', text: words };
    if (answer.differs && !override)
      return { at: 'answer', text: `This is not the true answer. ${OVERRIDE}` };
    return null;
  })();

  const all = Object.fromEntries(
    control.fields.map((f) => [f.key, shown(f) ? (values[f.key] ?? '') : '']),
  );
  return {
    values,
    override,
    picks: pickFields.length
      ? { most: pickFields.length, least, options }
      : null,
    picked,
    mayPass,
    passed,
    overruled,
    fields,
    guesses,
    told,
    answer,
    missing,
    payload: {
      ...all,
      ...(guesses && {
        ...Object.fromEntries(guesses.keys.map((key) => [key, ''])),
        ...Object.fromEntries(
          guesses.rows.flatMap((x, i) => [
            [`g${i + 1}player`, x.player],
            [`g${i + 1}role`, x.role],
          ]),
        ),
      }),
      ...Object.fromEntries(pickFields.map((f, i) => [f.key, picked[i] ?? ''])),
      ...(answer && answer.spec.kind !== 'fields'
        ? { info: answerText(answer.spec, settledPick(answer)) }
        : {}),
      choiceId: step.choice?.id ?? '',
    },
  };
}

// A field the command cannot do without.
const needed = (f: Field) =>
  !!f.required ||
  GUESSED_ROLE.test(f.key) ||
  ['curse', 'fracturedRole', 'invoke'].includes(f.key);

/** The answer as the command carries it, or null while unsettled. */
export function settledPick(a: AnswerForm): AnswerPick | null {
  const { values, count } = a.told;
  if (!values || (a.spec.kind === 'report' && count === undefined)) return null;
  if (['choice', 'number'].includes(a.spec.kind) && values.length !== 1)
    return null;
  return count === undefined ? { values } : { values, count };
}

// A true answer without its mark, as an answer to start from.
const plain = ({ values, count }: AnswerPick): AnswerDraft =>
  count === undefined ? { values } : { values, count };

function answerForm(
  game: GameView,
  spec: NightAnswer,
  picked: string[],
  values: Values,
  draft: NightDraft,
): AnswerForm {
  const seats = picked.map(
    (id) => game.players.find((p) => p.id === id)?.seat ?? 0,
  );
  const byVisit = !spec.fails && seats.some((s) => spec.fearedAt.includes(s));
  const unwell = spec.fails || byVisit;
  const at = spec.by ? String(values[spec.by.field]) : seatsKey(seats);
  const truth = spec.truths[at] ?? spec.truths[''];
  const key = `${at}:${unwell}`;
  const theirs = draft.answer?.for === key ? draft.answer : null;
  const open = truth?.open ? answerLabel(spec, truth) : '';
  // Who visited whom starts from the truth, which the Storyteller changes
  // line by line.
  const start: AnswerDraft =
    unwell && !open && spec.kind !== 'visits'
      ? (suggestedAnswer(spec, truth) ?? {
          values: null,
          count: suggestedCount(spec, truth),
        })
      : truth
        ? plain(truth)
        : { values: null };
  const form: AnswerForm = {
    spec,
    unwell,
    byVisit,
    truth:
      spec.kind === 'fields'
        ? spec.truth
        : truth && !open
          ? answerLabel(spec, truth)
          : '',
    told: theirs ? { values: theirs.values, count: theirs.count } : start,
    suggested:
      unwell &&
      !open &&
      !theirs &&
      spec.kind !== 'visits' &&
      !!(start.values ?? start.count),
    differs: false,
    honest: false,
    open,
    for: key,
  };
  const now = settledPick(form);
  if (spec.kind !== 'fields' && now && truth && !open) {
    const same = sameAnswer(now, truth);
    form.differs = !unwell && !same;
    form.honest = unwell && same;
  }
  return form;
}
