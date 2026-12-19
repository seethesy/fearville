'use client';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Check, LoaderCircle } from 'lucide-react';

/** Where a button that waits for the server stands. */
export type ActionState = 'idle' | 'blocked' | 'sending' | 'done';

/**
 * A server-backed button's label: its own label, then a spinner while it
 * waits, then a check with Done (or `done`) once the server answers. The
 * button keeps the width it had at rest while it waits, so its neighbours
 * never move. Put it as the button's only child.
 */
export function ActionLabel({
  state,
  children,
  sending = 'Sending…',
  done = 'Done',
}: {
  state: ActionState;
  children: ReactNode;
  sending?: string;
  done?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const restWidth = useRef(0);
  const busy = state === 'sending' || state === 'done';
  useLayoutEffect(() => {
    const button = ref.current?.parentElement;
    if (!button) return;
    if (!busy) {
      button.style.minWidth = '';
      restWidth.current = button.offsetWidth;
    } else if (restWidth.current) {
      button.style.minWidth = `${restWidth.current}px`;
    }
  }, [busy]);
  if (!busy)
    return (
      <span ref={ref} className="action-label is-rest">
        {children}
      </span>
    );
  return (
    <span ref={ref} key={state} className="action-label tap-swap">
      {state === 'sending' ? (
        <LoaderCircle className="action-spinner" aria-hidden="true" />
      ) : (
        <Check className="action-done" aria-hidden="true" />
      )}
      {state === 'sending' ? sending : done}
    </span>
  );
}
