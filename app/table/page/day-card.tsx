'use client';
import { ArrowRight, Lock } from 'lucide-react';
import type { Control } from '@/lib/game/types';
import { type TableContext } from './display.tsx';
import { ActionLabel } from '@/components/action-label';
import { ClockControls } from './clock-controls.tsx';
import { waitingReason, type NextAction } from './next-action.ts';

/**
 * The top of the Storyteller's day page: the action that moves the day
 * forward, named in words, as the page's one primary button, then the clock
 * and what else the phase offers. When the step cannot be taken yet the card
 * says what is missing beside the disabled button. The card is quiet, and
 * its button is not gold, while something else on the page comes first.
 */
export function NextActionCard({
  next,
  quiet = false,
  actions = [],
  game,
  open,
  socket,
  submit,
  controlPending,
  clock,
  timer,
}: {
  next: NextAction;
  quiet?: boolean;
  actions?: Control[];
} & Pick<
  TableContext,
  'game' | 'open' | 'socket' | 'submit' | 'controlPending' | 'clock' | 'timer'
>) {
  const pending = next.control ? controlPending(next.control) : 'idle';
  const reason =
    next.reason ??
    (next.control ? waitingReason(socket.connected, pending) : undefined);
  const other = game.controls.find((c) => c.action === 'overridePhase');
  return (
    <section
      className={'panel next-action' + (quiet ? '' : ' frame-gold')}
      aria-label="Next step"
      data-tutorial="flow-panel"
    >
      {reason && (
        <p className="next-action-reason" id="next-action-reason">
          <Lock aria-hidden="true" />
          {reason}
        </p>
      )}
      <button
        type="button"
        className={
          (quiet ? 'secondary full' : 'primary full') +
          (pending === 'sending' ? ' action-pending' : '')
        }
        aria-describedby={reason ? 'next-action-reason' : undefined}
        aria-busy={pending === 'sending' || undefined}
        disabled={!next.control || !!reason || pending !== 'idle'}
        onClick={() => next.control && open(next.control)}
      >
        <ActionLabel state={pending}>
          {next.label}
          <ArrowRight aria-hidden="true" />
        </ActionLabel>
      </button>
      <ClockControls
        {...{ game, timer, clock, submit, controlPending, socket }}
      />
      {actions.map((c) => {
        const state = controlPending(c);
        return (
          <button
            type="button"
            key={c.action}
            className={
              'secondary full' + (state === 'sending' ? ' action-pending' : '')
            }
            aria-busy={state === 'sending' || undefined}
            disabled={!socket.connected || state !== 'idle' || !!c.reason}
            onClick={() => open(c)}
          >
            <ActionLabel state={state}>{c.title}</ActionLabel>
          </button>
        );
      })}
      {other && (
        <button
          type="button"
          className="quiet-link"
          onClick={() => open(other)}
        >
          Another phase
        </button>
      )}
    </section>
  );
}
