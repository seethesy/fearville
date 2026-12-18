'use client';
import { Minus, Plus } from 'lucide-react';
import { VoteChoices } from '@/components/vote-choices';
import {
  formatTimer,
  stepTimer,
  TIMER_MAX,
  TIMER_MIN,
} from '@/lib/game/timer-format';
import type { Field } from '@/lib/game/types';
import { BubblePicker } from '@/components/bubble-picker';
import type { BubblePlayer } from '@/components/bubble-picker-model';
import { Checkbox } from '@/components/ui/checkbox';
export type Values = Record<string, string | number | boolean>;
export function FieldInput({
  field,
  value,
  onChange,
  override = false,
  players = [],
  script,
  storyteller = false,
}: {
  field: Field;
  value: string | number | boolean;
  onChange: (value: string | number | boolean) => void;
  /** The form's "Override standard rules" value: unlocks soft-rule options. */
  override?: boolean;
  /** Seats, to name player bubbles (roles only in the host view). */
  players?: readonly BubblePlayer[];
  script?: string;
  /** Team colours and role cards: the Storyteller's view only. */
  storyteller?: boolean;
}) {
  if (field.type === 'hidden') return null;
  if (field.type === 'timer')
    return <TimerField field={field} value={value} onChange={onChange} />;
  if (field.key === 'yes' && field.label === 'Vote')
    return (
      <div className="field">
        {field.label}
        <VoteChoices value={String(value)} onChange={onChange} />
      </div>
    );
  if (
    field.type === 'select' &&
    field.options &&
    (['outcome', 'winner'].includes(field.key) ||
      (field.options.length === 2 &&
        field.options.every((o) =>
          ['true', 'false', 'good', 'evil', 'yes', 'no'].includes(o.value),
        )))
  )
    return (
      <fieldset className="field">
        <legend>{field.label}</legend>
        <div className="short-choices">
          {field.options.map((o) => (
            <button
              type="button"
              className="secondary"
              key={o.value}
              aria-pressed={String(value) === o.value}
              onClick={() => onChange(o.value)}
            >
              {o.label}
            </button>
          ))}
        </div>
      </fieldset>
    );
  if (field.type === 'checkbox')
    return (
      <label className="check-field">
        <Checkbox
          checked={!!value}
          onCheckedChange={(v) => onChange(v === true)}
        />
        {field.label}
      </label>
    );
  // Every other select is a bubble picker (players inline, roles in
  // a popover grouped by team), greyed out with the reason when ineligible.
  if (field.type === 'select') {
    const chosen = field.options?.find((o) => o.value === String(value ?? ''));
    return (
      <div className="bubble-field-wrap">
        <BubblePicker
          label={field.label}
          options={field.options ?? []}
          value={String(value ?? '')}
          onChange={(v) => onChange(v)}
          override={override}
          players={players}
          script={script}
          storyteller={storyteller}
        />
        {field.hint && <span className="hint">{field.hint}</span>}
        {chosen?.reason && (
          <span className="hint option-reason">{chosen.reason}</span>
        )}
      </div>
    );
  }
  return (
    <label className="field">
      {field.label}
      {field.type === 'textarea' ? (
        <textarea
          rows={4}
          value={String(value ?? '')}
          maxLength={12000}
          required={field.required}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          type={field.type}
          value={String(value ?? '')}
          min={field.min}
          max={field.max}
          maxLength={field.key === 'name' ? 32 : 1000}
          required={field.required}
          onChange={(e) =>
            onChange(
              field.type === 'number' ? Number(e.target.value) : e.target.value,
            )
          }
        />
      )}{' '}
      {field.hint && <span className="hint">{field.hint}</span>}
    </label>
  );
}

/** A timer as min:sec between minus and plus, 15 seconds a press. */
function TimerField({
  field,
  value,
  onChange,
}: {
  field: Field;
  value: string | number | boolean;
  onChange: (value: number) => void;
}) {
  const seconds = Number(value) || 0;
  const min = field.min ?? TIMER_MIN;
  const max = field.max ?? TIMER_MAX;
  return (
    <fieldset className="timer-field">
      <legend className="timer-field-label">{field.label}</legend>
      <button
        type="button"
        className="timer-step"
        aria-label={`Less time for ${field.label}`}
        disabled={seconds <= min}
        onClick={() => onChange(Math.max(min, stepTimer(seconds, -1)))}
      >
        <Minus aria-hidden="true" />
      </button>
      <output className="timer-value" aria-live="polite">
        {formatTimer(seconds)}
      </output>
      <button
        type="button"
        className="timer-step"
        aria-label={`More time for ${field.label}`}
        disabled={seconds >= max}
        onClick={() => onChange(Math.min(max, stepTimer(seconds, 1)))}
      >
        <Plus aria-hidden="true" />
      </button>
    </fieldset>
  );
}
