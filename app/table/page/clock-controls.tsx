'use client';
import { Pause, Play } from 'lucide-react';
import type { Control } from '@/lib/game/types';
import { TIMER_STEP } from '@/lib/game/timer-format';
import { type TableContext } from './display.tsx';
import { controlValues } from './pending.ts';

/**
 * The Storyteller's clock: 15 seconds less, pause or resume with the time
 * that is left, 15 seconds more. It moves the phase's timer by day and the
 * players' time to choose at night, for every device at once. Once a phase's
 * time is up there is only time to add, a minute at once too. Nothing shows
 * while no clock runs and none is paused.
 */
export function ClockControls({
  game,
  timer,
  clock,
  submit,
  controlPending,
  socket,
}: Pick<
  TableContext,
  'game' | 'timer' | 'clock' | 'submit' | 'controlPending' | 'socket'
>) {
  const control = (action: string) =>
    game.controls.find((c) => c.action === action);
  const move = control('extend');
  const hold = control('pause') ?? control('resume');
  if (!game.host || !timer || !move || !hold) return null;
  const busy = (c: Control) =>
    !socket.connected || controlPending(c) !== 'idle';
  const step = (seconds: number, name: string, off = false) => (
    <button
      type="button"
      className="secondary clock-step"
      aria-label={name}
      disabled={off || busy(move)}
      onClick={() => void submit(move, { ...controlValues(move), seconds })}
    >
      {seconds < 0 ? `−${-seconds}` : `+${seconds}`}
    </button>
  );
  const Mark = hold.action === 'pause' ? Pause : Play;
  return (
    <fieldset
      className={'clock-controls' + (timer.up ? ' is-up' : '')}
      aria-label="Clock"
      data-tutorial="timer-actions"
    >
      {step(-TIMER_STEP, `${TIMER_STEP} seconds less`, timer.up)}
      <button
        type="button"
        className="secondary clock-hold"
        aria-label={timer.up ? 'Time’s up' : `${hold.title}, ${clock} left`}
        disabled={timer.up || busy(hold)}
        onClick={() => void submit(hold, controlValues(hold))}
      >
        {!timer.up && <Mark aria-hidden="true" />}
        <span className="figure">{clock}</span>
      </button>
      {step(TIMER_STEP, `${TIMER_STEP} seconds more`)}
      {timer.up && step(60, '1 minute more')}
    </fieldset>
  );
}
