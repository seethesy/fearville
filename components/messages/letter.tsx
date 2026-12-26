'use client';
import type { ReactNode } from 'react';
import { firstLine } from '../message-threads';

/** A time of day the way the reader's device writes it. */
export function ShortTime({
  at,
  className,
}: {
  at: number;
  className?: string;
}) {
  return (
    <time className={className} dateTime={new Date(at).toISOString()}>
      {new Date(at).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })}
    </time>
  );
}

/** The conversations as a pile of letters, smaller where there are `many`. */
export function Letters({
  ref,
  many = false,
  children,
}: {
  ref?: React.Ref<HTMLElement>;
  many?: boolean;
  children: ReactNode;
}) {
  return (
    <nav
      className="letters"
      data-many={many || undefined}
      aria-label="Conversations"
      ref={ref}
    >
      <ul>{children}</ul>
    </nav>
  );
}

/**
 * One conversation as a letter: who it is with, their picture as its stamp,
 * the last message's first line and time, and how many messages are unread.
 * `tag` says what the other side is when their name alone does not.
 */
export function Letter({
  id,
  name,
  tag,
  picture,
  last,
  mine,
  empty,
  unread,
  current,
  onOpen,
}: {
  id: string;
  name: string;
  tag?: string;
  picture: ReactNode;
  last?: { text: string; at: number };
  /** The reader wrote the last message. */
  mine?: boolean;
  /** Shown while there is no message. */
  empty: string;
  unread: number;
  current?: boolean;
  onOpen: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        className="letter"
        data-thread={id}
        aria-current={current ? 'true' : undefined}
        onClick={onOpen}
      >
        <svg
          className="letter-postmark"
          viewBox="0 0 54 26"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M0 3q9-6 18 0t18 0 18 0M0 13q9-6 18 0t18 0 18 0M0 23q9-6 18 0t18 0 18 0" />
        </svg>
        <span className="letter-words">
          <strong>{name}</strong>
          {tag && <small className="letter-tag">{tag}</small>}
          <span className="letter-last">
            <span>
              {last ? (mine ? 'You: ' : '') + firstLine(last.text) : empty}
            </span>
            {last && <ShortTime at={last.at} />}
          </span>
        </span>
        <span className="letter-stamp">{picture}</span>
        {unread > 0 && (
          <span className="message-badge" aria-label={`${unread} unread`}>
            {unread}
          </span>
        )}
      </button>
    </li>
  );
}
