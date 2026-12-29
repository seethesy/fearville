'use client';
import { ArrowRight, Lock } from 'lucide-react';
import type { ReactNode } from 'react';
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
 * its button is not gold, while something else on the page comes first. Once
 * the phase's time is up the step stands out: the phase waits for it.
 */
export function NextActionCard({
  next,
  quiet = false,
  bar = false,
  actions = [],
  children,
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
  /** The step stands in a bar above the tab bar, not in the card. */
  bar?: boolean;
  actions?: Control[];
  children?: ReactNode;
} & Pick<
  TableContext,
  'game' | 'open' | 'socket' | 'submit' | 'controlPending' | 'clock' | 'timer'
>) {
  const other = game.controls.find((c) => c.action === 'overridePhase');
  const due = !!timer?.up && !!next.control;
  const step = (
    <StepButton {...{ next, quiet, open, socket, controlPending }} />
  );
  return (
    <section
      className={
        'panel next-action' +
        (quiet || bar ? '' : ' frame-gold') +
        (due ? ' is-due' : '')
      }
      aria-label="Next step"
      data-tutorial="flow-panel"
    >
      {bar ? <div className="teller-bar">{step}</div> : step}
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
      {children}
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

/** The step itself, with the reason beside it while it cannot be taken. */
function StepButton({
  next,
  quiet,
  open,
  socket,
  controlPending,
}: { next: NextAction; quiet: boolean } & Pick<
  TableContext,
  'open' | 'socket' | 'controlPending'
>) {
  const pending = next.control ? controlPending(next.control) : 'idle';
  const reason =
    next.reason ??
    (next.control ? waitingReason(socket.connected, pending) : undefined);
  return (
    <>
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
        disabled={
          !(next.control || next.press) || !!reason || pending !== 'idle'
        }
        onClick={() =>
          next.press ? next.press() : next.control && open(next.control)
        }
      >
        <ActionLabel state={pending}>
          {next.label}
          <ArrowRight aria-hidden="true" />
        </ActionLabel>
      </button>
    </>
  );
}
