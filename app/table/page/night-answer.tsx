'use client';
import { useState } from 'react';
import { X } from 'lucide-react';
import { BubblePicker } from '@/components/bubble-picker';
import { answerLabel } from '@/lib/game/night-answers';
import type { Option } from '@/lib/game/types';
import { type TableContext } from './display.tsx';
import {
  playerOptions,
  settledPick,
  type AnswerDraft,
  type AnswerForm,
} from './night-form.ts';
import { PickTiles } from './night-picks.tsx';

/**
 * What the task's player is told. A working ability has its true answer ready
 * to send. For one that fails, the true answer always shows and the page may
 * suggest a false one; an answer that names players or roles is never
 * suggested, so the Storyteller picks every name.
 */
export function NightAnswerField({
  answer,
  name,
  why,
  game,
  onChange,
  children,
}: {
  answer: AnswerForm;
  /** Who is told. */
  name: string;
  /** What makes their ability fail: "feared", "drunk". */
  why: string;
  game: TableContext['game'];
  onChange: (told: AnswerDraft) => void;
  /** The answer's own fields, for a task that has them. */
  children?: React.ReactNode;
}) {
  const { spec, unwell, told } = answer;
  const [changing, setChanging] = useState(false);
  const names = spec.kind === 'names' || spec.kind === 'report';
  const settled = settledPick(answer);
  const picking = names && (unwell || changing);
  return (
    <section
      className="night-field night-answer"
      data-unwell={unwell || undefined}
    >
      <h4 className="night-label">
        <span>{name} learns</span>
        {unwell && answer.truth && spec.kind !== 'fields' && (
          <span className="chip is-gold night-true">True: {answer.truth}</span>
        )}
      </h4>
      {unwell && (
        <p className="night-warning">
          {answer.byVisit
            ? `Visiting the Black Hole’s player fears ${name}, so this may be false.`
            : `${name} is ${why}, so this may be false.`}
          {answer.suggested &&
            (spec.kind === 'report'
              ? ' A false number is suggested; the names are yours to choose.'
              : ' A false answer is suggested. Change it if you like.')}
        </p>
      )}
      {answer.open && (
        <p className="night-truth">
          You decide: both answers are allowed. {answer.open} is suggested.
        </p>
      )}
      {spec.kind === 'fields' && answer.truth && (
        <p className="night-truth">
          {unwell && <strong>True: </strong>}
          {answer.truth}
        </p>
      )}
      {children}
      {names && !picking && settled && (
        <div className="night-told">
          <span>
            <small>{spec.label}</small>
            <strong>{answerLabel(spec, settled)}</strong>
          </span>
          <button
            type="button"
            className="secondary"
            onClick={() => setChanging(true)}
          >
            Change
          </button>
        </div>
      )}
      {picking && (
        <Names
          label={spec.label}
          options={spec.options}
          nothing={spec.nothingLabel}
          chosen={told.values}
          game={game}
          onChange={(values) => onChange({ ...told, values })}
        />
      )}
      {picking && spec.counts && (
        <Choices
          label={spec.counts.label}
          options={spec.counts.options}
          value={told.count}
          onChange={(count) => onChange({ ...told, count })}
        />
      )}
      {(spec.kind === 'choice' || spec.kind === 'number') && (
        <Choices
          label={spec.label}
          options={spec.options}
          value={told.values?.[0]}
          onChange={(value) => onChange({ values: [value] })}
        />
      )}
      {answer.differs && (
        <p className="night-warning">
          This differs from the true answer: {answer.truth}.
        </p>
      )}
    </section>
  );
}

/** A few answers side by side; the chosen one is lit. */
function Choices({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Option[];
  value: string | undefined;
  onChange: (value: string) => void;
}) {
  return (
    <fieldset className="night-choices">
      <legend>{label}</legend>
      <div>
        {options.map((o) => (
          <button
            type="button"
            key={o.value}
            aria-pressed={o.value === value}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Any number of players or roles, or outright nobody. */
function Names({
  label,
  options,
  nothing,
  chosen,
  game,
  onChange,
}: {
  label: string;
  options: Option[];
  nothing: string;
  chosen: string[] | null;
  game: TableContext['game'];
  onChange: (values: string[] | null) => void;
}) {
  const none = (
    <button
      type="button"
      aria-pressed={chosen?.length === 0}
      onClick={() => onChange(chosen?.length === 0 ? null : [])}
    >
      {nothing}
    </button>
  );
  const change = (values: string[]) => onChange(values.length ? values : null);
  const seats = playerOptions(
    { key: '', label, type: 'select', options },
    game,
  );
  if (seats)
    return (
      <>
        <PickTiles
          label={label}
          most={Infinity}
          options={seats}
          chosen={chosen ?? []}
          override={false}
          players={game.players}
          onChange={change}
        />
        <div className="night-options">{none}</div>
      </>
    );
  const picked = chosen ?? [];
  return (
    <>
      <BubblePicker
        label={label}
        options={options.filter((o) => !picked.includes(o.value))}
        value=""
        placeholder={picked.length ? 'Add another…' : 'Choose…'}
        onChange={(value) => value && change([...picked, value])}
        players={game.players}
        script={game.script}
        storyteller
      />
      <div className="night-options">
        {picked.map((value) => {
          const text = options.find((o) => o.value === value)?.label ?? value;
          return (
            <button
              type="button"
              key={value}
              aria-pressed="true"
              aria-label={`Remove ${text}`}
              onClick={() => change(picked.filter((x) => x !== value))}
            >
              {text}
              <X aria-hidden="true" />
            </button>
          );
        })}
        {none}
      </div>
    </>
  );
}
