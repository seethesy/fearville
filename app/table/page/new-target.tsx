'use client';
import { useState } from 'react';
import { ActionLabel } from '@/components/action-label';
import type { Control, Field } from '@/lib/game/types';
import { type TableContext } from './display.tsx';
import { PickTiles } from './night-picks.tsx';
import { controlValues } from './pending.ts';

/** Who comes next for an Executioner: everybody the rules allow, as tiles. */
export function TargetTiles({
  ask,
  value,
  players,
  onChange,
}: {
  ask: Field;
  value: string;
  players: TableContext['game']['players'];
  onChange: (id: string) => void;
}) {
  return (
    <PickTiles
      label={ask.label}
      most={1}
      options={ask.options ?? []}
      chosen={value ? [value] : []}
      override={false}
      players={players}
      onChange={([id]) => onChange(id ?? '')}
    />
  );
}

/**
 * An Executioner whose target is gone waits for another. The Storyteller
 * picks one here, by night or by day, and only that Executioner is told.
 */
export function NewTarget({
  control,
  game,
  submit,
  controlPending,
  socket,
}: Pick<TableContext, 'game' | 'submit' | 'controlPending' | 'socket'> & {
  control: Control;
}) {
  const [picked, setPicked] = useState('');
  const ask = control.fields.find((f) => f.key === 'target');
  if (!ask) return null;
  // Someone who can no longer be picked is not chosen any more.
  const value = ask.options?.some((o) => o.value === picked) ? picked : '';
  const name = ask.options?.find((o) => o.value === value)?.label;
  const pending = controlPending(control);
  return (
    <section
      className="dawn-note new-target"
      data-open
      aria-label={control.title}
    >
      <p>{control.description}</p>
      <TargetTiles
        ask={ask}
        value={value}
        players={game.players}
        onChange={setPicked}
      />
      <button
        type="button"
        className={
          'primary full' + (pending === 'sending' ? ' action-pending' : '')
        }
        disabled={!value || !socket.connected || pending !== 'idle'}
        aria-busy={pending === 'sending' || undefined}
        onClick={() =>
          void submit(control, { ...controlValues(control), target: value })
        }
      >
        <ActionLabel state={pending}>
          {name ? `Make ${name} the target` : 'Choose a player'}
        </ActionLabel>
      </button>
    </section>
  );
}
