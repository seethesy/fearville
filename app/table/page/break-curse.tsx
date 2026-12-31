'use client';
import { useState } from 'react';
import { ActionLabel } from '@/components/action-label';
import { BubblePicker } from '@/components/bubble-picker';
import { curseDef, type Control } from '@/lib/game/types';
import { type TableContext } from './display.tsx';
import { controlValues } from './pending.ts';

/** Whether a control is the choice this panel offers. */
export const breaksCurse = (c: Control) => c.action === 'redTulip';

/**
 * A player whose death lets them break a curse: which ones are in play, and
 * the one they choose. It stands on their page by day and by night until they
 * have chosen or the next dawn comes, and reads the same if nothing breaks.
 */
export function BreakCurse({
  control,
  submit,
  controlPending,
  online,
}: Pick<TableContext, 'submit' | 'controlPending'> & {
  control: Control;
  online: boolean;
}) {
  const [curse, setCurse] = useState('');
  const [refused, setRefused] = useState('');
  const field = control.fields.find((f) => f.key === 'curse');
  if (!field) return null;
  const name = field.options?.find((o) => o.value === curse)?.label;
  const payload = { ...controlValues(control), curse };
  const pending = controlPending(control, payload);
  async function send() {
    setRefused('');
    setRefused((await submit(control, payload, true)) || '');
  }
  return (
    <section
      className="panel frame-gold break-curse"
      aria-label={control.title}
    >
      <h2>{control.title}</h2>
      <p>{control.description}</p>
      <BubblePicker
        label={field.label}
        options={field.options ?? []}
        value={curse}
        kind="plain"
        hideLabel
        onChange={(value) => {
          setCurse(value);
          setRefused('');
        }}
      />
      {name && <p className="hint">{curseDef(curse)?.description}</p>}
      {refused && (
        <p className="error" role="alert">
          {refused}
        </p>
      )}
      <button
        type="button"
        className={
          'primary full' + (pending === 'sending' ? ' action-pending' : '')
        }
        disabled={!name || !online || pending !== 'idle'}
        aria-busy={pending === 'sending' || undefined}
        onClick={() => void send()}
      >
        <ActionLabel state={pending}>
          {name ? `Break ${name}` : 'Choose a curse'}
        </ActionLabel>
      </button>
    </section>
  );
}
