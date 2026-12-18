'use client';
import { ArrowRight, Lock } from 'lucide-react';
import { PendingLabel, type TableContext } from './display.tsx';
import { waitingReason, type NextAction } from './next-action.ts';

/**
 * The top of the Storyteller's day page: the action that moves the day
 * forward, named in words, as the page's one primary button. When it cannot
 * be pressed yet the card says why beside the disabled button.
 */
export function NextActionCard({
  next,
  open,
  socket,
  controlPending,
}: { next: NextAction } & Pick<
  TableContext,
  'open' | 'socket' | 'controlPending'
>) {
  const pending = next.control ? controlPending(next.control) : 'idle';
  const reason =
    next.reason ??
    (next.control ? waitingReason(socket.connected, pending) : undefined);
  return (
    <section
      className="panel next-action"
      aria-labelledby="next-action-title"
      data-tutorial="next-action"
    >
      <h2 id="next-action-title">{next.label}</h2>
      {reason && (
        <p className="next-action-reason" id="next-action-reason">
          <Lock aria-hidden="true" />
          {reason}
        </p>
      )}
      <button
        type="button"
        className={
          'primary full' + (pending === 'sending' ? ' action-pending' : '')
        }
        aria-describedby={reason ? 'next-action-reason' : undefined}
        aria-busy={pending === 'sending' || undefined}
        disabled={!next.control || !!reason || pending !== 'idle'}
        onClick={() => next.control && open(next.control)}
      >
        {pending === 'sending' ? (
          <PendingLabel />
        ) : (
          <>
            {next.label}
            <ArrowRight aria-hidden="true" />
          </>
        )}
      </button>
    </section>
  );
}
