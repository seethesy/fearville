'use client';
import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { ActionLabel } from '@/components/action-label';
import { GlossaryText } from '@/components/glossary-text';
import { NightGuesses, type Guess } from '@/components/night-choice/guesses';
import { choosable } from '@/lib/game/eligibility';
import type { Control, Field } from '@/lib/game/types';
import { Confirm } from './confirm.tsx';
import { type TableContext } from './display.tsx';
import { FieldInput } from './fields.tsx';
import { NightAnswerField } from './night-answer.tsx';
import {
  nightForm,
  playerOptions,
  withPicks,
  withTheirs,
  type NightDraft,
  type NightForm,
  type NightStep,
} from './night-form.ts';
import type { NightTask } from './night-order.ts';
import { PickTiles } from './night-picks.tsx';
import { NightStatuses } from './night-statuses.tsx';
import { controlValues } from './pending.ts';
import { usePreview } from './use-preview.ts';

type Shared = Pick<
  TableContext,
  | 'game'
  | 'name'
  | 'open'
  | 'submit'
  | 'controlPending'
  | 'actionPending'
  | 'socket'
  | 'error'
  | 'nightWindowActive'
  | 'clock'
>;
export type OpenTaskProps = Shared & {
  task: NightTask;
  control: Control;
  step: NightStep;
  later: Control | undefined;
  skip: Control | undefined;
  draft: NightDraft;
  setDraft: (draft: NightDraft) => void;
  /** Called as the task is resolved, skipped or put off from here. */
  onAct: () => void;
};

/**
 * Everything the open task needs, in place: what the ability does, the
 * player's states, who it chooses, what its player is told and the message as
 * they will read it. One button resolves it and stays on a phone's screen,
 * gray with the reason until everything is settled.
 */
export function OpenTask(props: OpenTaskProps) {
  const { game, task, control, step, draft, setDraft, socket, name } = props;
  const form = nightForm(game, control, step, draft);
  const waiting = props.nightWindowActive;
  const { preview, last, check } = usePreview(
    socket,
    game.version,
    waiting || form.missing ? null : { ...form.payload, action: 'night' },
    step.statuses.map((s) => (s.active ? s.key : '')).join() + step.impaired,
  );
  const [sent, setSent] = useState('');
  const [asking, setAsking] = useState<'truth' | 'skip' | null>(null);
  const command = JSON.stringify(form.payload);
  const refused =
    preview?.refused ?? (props.error && sent === command ? props.error : '');
  const pending = props.controlPending(control);
  const act = (c: Control, payload: Record<string, unknown>) => {
    setAsking(null);
    setSent(command);
    props.onAct();
    void props.submit(c, payload as ReturnType<typeof controlValues>);
  };
  const resolve = () => act(control, form.payload);
  // The truth goes to a player whose ability fails only on purpose.
  const press = async () => {
    const { answer } = form;
    if (answer?.unwell) {
      const honest =
        answer.spec.kind === 'fields'
          ? (preview ?? (await check()))?.untrue === false
          : answer.honest;
      if (honest) return setAsking('truth');
    }
    resolve();
  };
  const change = (key: string, value: string | number | boolean) =>
    setDraft({ ...draft, values: { ...draft.values, [key]: value } });
  // What the answer says itself is not said twice.
  const notes = (control.notes ?? []).filter((n) => n !== form.answer?.truth);
  const reason = waiting
    ? `Players are still choosing: ${props.clock} left.`
    : (form.missing?.text ?? refused);
  const failure = refused && (
    <p role="alert" className="error">
      {refused}
    </p>
  );
  return (
    <>
      {step.ability ? (
        <p className="night-ability">
          <GlossaryText text={step.ability} />
        </p>
      ) : (
        !notes.length && <p className="muted">{control.description}</p>
      )}
      <NightStatuses {...props} />
      {notes.map((note) => (
        <p className="night-note" key={note}>
          {note}
        </p>
      ))}
      <Picks form={form} {...{ game, step, draft, setDraft, name }} />
      <Guesses form={form} {...{ game, step, draft, setDraft }} />
      {!form.answer && failure}
      <Fields
        {...{ form, game, change, draft, setDraft }}
        fields={form.fields}
      />
      {form.answer && (
        <>
          <NightAnswerField
            key={form.answer.for}
            answer={form.answer}
            name={step.playerName}
            why={
              step.statuses
                .filter((s) => ['feared', 'drunk'].includes(s.key) && s.active)
                .map((s) => s.name.toLowerCase())
                .join(' and ') || 'not able to use their ability'
            }
            game={game}
            onChange={(told) =>
              setDraft({ ...draft, answer: { ...told, for: form.answer!.for } })
            }
          >
            <Fields
              {...{ form, game, change, draft, setDraft }}
              fields={form.told}
            />
          </NightAnswerField>
          {failure}
        </>
      )}
      {control.fields.some((f) => f.key === 'override') && hasRules(form) && (
        <label className="check-setting night-override">
          <span>Override the rules</span>
          <input
            type="checkbox"
            checked={form.override}
            onChange={(e) => change('override', e.target.checked)}
          />
        </label>
      )}
      {!!last?.messages?.length && (
        <section
          className="night-field night-preview"
          aria-label="The message"
          data-stale={!preview || undefined}
        >
          {last.messages.map((m) => (
            <div key={m.to}>
              <h4 className="night-label">{m.name} will read</h4>
              <blockquote>{m.text}</blockquote>
            </div>
          ))}
        </section>
      )}
      <div className="night-go" data-tutorial="flow-actions">
        {reason && <p>{reason}</p>}
        <button
          type="button"
          className={
            'primary full' + (pending === 'sending' ? ' action-pending' : '')
          }
          aria-busy={pending === 'sending' || undefined}
          disabled={!socket.connected || pending !== 'idle' || !!reason}
          onClick={() => void press()}
        >
          <ActionLabel state={pending}>
            {form.answer ? `Tell ${step.playerName}` : 'Resolve'}
          </ActionLabel>
        </button>
      </div>
      <Aside {...props} act={act} ask={() => setAsking('skip')} />
      <Confirm
        open={asking === 'truth'}
        title={`Tell ${step.playerName} the truth?`}
        text={`Their ability fails tonight, and this is the true answer${form.answer && !['fields', 'visits'].includes(form.answer.spec.kind) ? `: ${form.answer.truth}` : ''}.`}
        action="Send the truth"
        connected={socket.connected}
        onClose={() => setAsking(null)}
        onAction={resolve}
      />
      <Confirm
        open={asking === 'skip'}
        title={`Skip ${task.name}?`}
        text={props.skip?.description ?? ''}
        action="Skip task"
        danger
        connected={socket.connected}
        onClose={() => setAsking(null)}
        onAction={() =>
          props.skip && act(props.skip, controlValues(props.skip))
        }
      />
    </>
  );
}

// The switch changes nothing on a task with nothing to choose.
const hasRules = (form: NightForm) =>
  !!form.picks || !!form.guesses || !!form.answer || form.fields.length > 0;

/** Put the task off, once, or leave it out for tonight. */
function Aside({
  task,
  later,
  skip,
  act,
  ask,
  controlPending,
  socket,
  nightWindowActive,
}: OpenTaskProps & {
  act: (c: Control, payload: Record<string, unknown>) => void;
  ask: () => void;
}) {
  const busy = (c: Control) =>
    !socket.connected || controlPending(c) !== 'idle';
  return (
    <div className="night-aside">
      {later && (
        <button
          type="button"
          className="secondary button-small"
          disabled={busy(later) || !!task.later}
          onClick={() => act(later, controlValues(later))}
        >
          Later
        </button>
      )}
      {skip && (
        <button
          type="button"
          className="secondary button-small"
          disabled={busy(skip) || nightWindowActive}
          onClick={ask}
        >
          Skip
        </button>
      )}
      {task.later && <small>Already put off once.</small>}
    </div>
  );
}

/** Whom the ability chooses, or nobody where it may be kept. */
function Picks({
  form,
  game,
  step,
  draft,
  setDraft,
  name,
}: Pick<OpenTaskProps, 'game' | 'step' | 'draft' | 'setDraft' | 'name'> & {
  form: NightForm;
}) {
  const { picks } = form;
  if (!picks) return null;
  const choice = step.choice;
  const theirs = choice
    ? choice.pass
      ? 'nobody'
      : [choice.target, choice.target2, choice.target3]
          .filter((id): id is string => !!id)
          .map(name)
          .join(', ')
    : '';
  return (
    <>
      <PickTiles
        label={
          picks.most === 1
            ? 'Chosen player'
            : picks.least < picks.most
              ? `Up to ${picks.most} players`
              : `${picks.most} players`
        }
        most={picks.most}
        options={picks.options}
        chosen={form.picked}
        override={form.override}
        players={game.players}
        onChange={(ids) => setDraft(withPicks(draft, ids))}
      />
      {form.mayPass && (
        <div className="night-options">
          <button
            type="button"
            aria-pressed={form.passed}
            onClick={() =>
              setDraft({ ...withPicks(draft, []), passed: !form.passed })
            }
          >
            Nobody tonight
          </button>
        </div>
      )}
      {form.overruled && (
        <div className="night-told">
          <span>
            <small>{step.playerName} chose</small>
            <strong>{theirs}</strong>
          </span>
          <button
            type="button"
            className="secondary"
            onClick={() => setDraft(withTheirs(draft))}
          >
            Use their choice
          </button>
        </div>
      )}
    </>
  );
}

/** What the player guessed, each line with whether it is right. The roles are
 * the ones the Storyteller's own page shows. */
function Guesses({
  form,
  game,
  step,
  draft,
  setDraft,
}: Pick<OpenTaskProps, 'game' | 'step' | 'draft' | 'setDraft'> & {
  form: NightForm;
}) {
  if (!form.guesses) return null;
  const { rows, options } = form.guesses;
  const seatOf = (id: string) => game.players.find((p) => p.id === id);
  const all = options.map((o) => ({
    id: o.value,
    name: seatOf(o.value)?.name ?? o.label,
    seat: seatOf(o.value)?.seat ?? 0,
    eligible: choosable(o, form.override),
    knownRole: undefined,
  }));
  const right = ({ player, role }: Guess) => seatOf(player)?.role === role;
  return (
    <section className="night-field">
      <h4 className="night-label">{step.playerName}’s guesses</h4>
      <NightGuesses
        {...{ game, rows }}
        prompt={{ guesses: 'free', members: [], options: all }}
        busy={false}
        verdict={(row) =>
          row.player &&
          row.role && (
            <p className="guess-verdict" data-right={right(row) || undefined}>
              {right(row) ? <Check aria-hidden /> : <X aria-hidden />}
              {right(row) ? 'Right' : 'Wrong'}
            </p>
          )
        }
        onChange={(guesses) => setDraft({ ...draft, guesses })}
      />
    </section>
  );
}

/** Fields in a row; those that offer the same players share their tiles. */
function Fields({
  fields,
  form,
  game,
  change,
  draft,
  setDraft,
}: {
  fields: Field[];
  form: NightForm;
  change: (key: string, value: string | number | boolean) => void;
} & Pick<OpenTaskProps, 'game' | 'draft' | 'setDraft'>) {
  const seats = fields.filter((f) => playerOptions(f, game));
  // First player, second player: one question, answered in seat order so the
  // order of the names says nothing.
  const together = seats.length > 1 ? seats : [];
  const seatOf = (id: string) =>
    game.players.find((p) => p.id === id)?.seat ?? 0;
  return (
    <>
      {together.length > 0 && (
        <PickTiles
          label={`${together.length} players`}
          most={together.length}
          options={allOptions(together)}
          chosen={together
            .map((f) => String(form.values[f.key] ?? ''))
            .filter(Boolean)}
          override={form.override}
          players={game.players}
          onChange={(ids) =>
            setDraft({
              ...withPicks(
                draft,
                ids.toSorted((a, b) => seatOf(a) - seatOf(b)),
                together.map((f) => f.key),
              ),
              passed: draft.passed,
            })
          }
        />
      )}
      {fields.map((f) => {
        if (together.includes(f)) return null;
        const options = playerOptions(f, game);
        const value = form.values[f.key];
        return options ? (
          <PickTiles
            key={f.key}
            label={f.label}
            most={1}
            options={options}
            chosen={value ? [String(value)] : []}
            override={form.override}
            players={game.players}
            onChange={([id]) => change(f.key, id ?? '')}
          />
        ) : (
          <FieldInput
            key={f.key}
            field={f}
            value={value}
            override={form.override}
            players={game.players}
            script={game.script}
            storyteller
            onChange={(v) => change(f.key, v)}
          />
        );
      })}
    </>
  );
}

// Each field leaves out what the others hold; together they offer everyone.
const allOptions = (fields: Field[]) =>
  [
    ...new Map(
      fields.flatMap((f) => f.options ?? []).map((o) => [o.value, o]),
    ).values(),
  ].filter((o) => o.value);
