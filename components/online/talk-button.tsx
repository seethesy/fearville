'use client';
import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import type { MicState } from '@/lib/voice/call';

/** What a held button is called while it is not held, and while it is. */
export type TalkWords = { on: string; off: string; hold: string; held: string };

/**
 * On from the press to the release, by touch, mouse or keyboard. Everything
 * that could hide the release counts as one: the finger slides away or the
 * system takes the touch, the button loses focus, the window does, the page is
 * hidden, or the button leaves the screen.
 */
function useHold(set: (on: boolean) => void) {
  const held = useRef(false);
  // Kept beside the listeners, so a new render never looks like a release.
  const latest = useRef(set);
  useEffect(() => {
    latest.current = set;
  }, [set]);
  const end = useCallback(() => {
    if (!held.current) return;
    held.current = false;
    latest.current(false);
  }, []);
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) end();
    };
    window.addEventListener('blur', end);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('blur', end);
      document.removeEventListener('visibilitychange', hidden);
      end();
    };
  }, [end]);
  const begin = () => {
    if (held.current) return;
    held.current = true;
    set(true);
  };
  const isKey = (key: string) => key === ' ' || key === 'Enter';
  return {
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return;
      // The release is this button's wherever the finger ends up.
      e.currentTarget.setPointerCapture(e.pointerId);
      begin();
    },
    onPointerUp: end,
    onPointerCancel: end,
    onLostPointerCapture: end,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (!isKey(e.key)) return;
      e.preventDefault();
      if (!e.repeat) begin();
    },
    onKeyUp: (e: React.KeyboardEvent) => {
      if (isKey(e.key)) end();
    },
    onBlur: end,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
}

/**
 * The button that opens a microphone: a tap turns it on and another turns it
 * off, or, with `hold`, it is on while the button is held. The label always
 * says what the button does, and the line beside it who can hear.
 */
export function TalkButton({
  state,
  hold,
  words,
  icon,
  disabled,
  describedBy,
  className = 'secondary',
  set,
}: {
  state: MicState;
  hold: boolean;
  words: TalkWords;
  icon: ReactNode;
  disabled?: boolean;
  /** The id of the line that says why it cannot be used. */
  describedBy?: string;
  className?: string;
  set: (on: boolean) => void;
}) {
  const holding = useHold(set);
  const label = hold
    ? state === 'on'
      ? words.held
      : words.hold
    : state === 'off'
      ? words.on
      : words.off;
  return (
    <button
      type="button"
      className={`${className} talk-button`}
      data-on={state === 'on' || undefined}
      data-hold={hold || undefined}
      aria-pressed={hold ? state === 'on' : undefined}
      aria-label={hold ? words.hold : undefined}
      aria-busy={state === 'starting' || undefined}
      aria-describedby={describedBy}
      disabled={disabled}
      {...(hold ? holding : { onClick: () => set(state === 'off') })}
    >
      {state === 'starting' ? (
        <LoaderCircle className="action-spinner" aria-hidden="true" />
      ) : (
        icon
      )}
      {label}
    </button>
  );
}
