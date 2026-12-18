'use client';
import { useEffect, useRef } from 'react';
import type { TextMessage } from '@/lib/game/online/text';

/**
 * The messages of an Online Play conversation, oldest first, in a log that
 * scrolls inside itself and stays at the newest message while the reader is
 * there.
 */
export function TextFeed({
  label,
  items,
  me,
  nameOf,
  live,
  dated = false,
  loading = false,
  error = '',
  empty,
  older,
  report,
}: {
  /** Names the log for screen readers. */
  label: string;
  items: TextMessage[];
  /** The reader's seat: its messages read as "You". */
  me: string;
  nameOf: (seat: string) => string;
  /** New messages are announced. */
  live: boolean;
  /** Show the day with the time, for a conversation read later. */
  dated?: boolean;
  loading?: boolean;
  error?: string;
  /** What to say when nothing was said. */
  empty: string;
  /** Present while earlier messages remain to be read. */
  older?: { busy: boolean; error: string; load: () => void };
  /**
   * Present where the reader may report a message: every message that is
   * not their own offers Report, or says that it was reported.
   */
  report?: { open: (message: TextMessage) => void; done: ReadonlySet<string> };
}) {
  const feed = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const last = items.at(-1)?.id;
  useEffect(() => {
    if (nearBottom.current && feed.current)
      feed.current.scrollTop = feed.current.scrollHeight;
  }, [last]);
  return (
    <div
      className="conversation-feed"
      ref={feed}
      role="log"
      aria-label={label}
      aria-live={live ? 'polite' : 'off'}
      onScroll={() => {
        const el = feed.current;
        if (el)
          nearBottom.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      }}
    >
      {older && (
        <button
          type="button"
          className="secondary"
          disabled={older.busy}
          onClick={older.load}
        >
          {older.busy ? 'Loading…' : 'Load older messages'}
        </button>
      )}
      {older?.error && (
        <p className="error" role="alert">
          {older.error}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!items.length && !error && (
        <p className="muted">{loading ? 'Loading…' : empty}</p>
      )}
      {items.map((m) => (
        <article
          key={m.id}
          className={`chat-bubble ${m.from === me ? 'outgoing' : 'incoming'}`}
        >
          <small>{m.from === me ? 'You' : nameOf(m.from)}</small>
          <p>{m.text}</p>
          <time dateTime={new Date(m.at).toISOString()}>
            {dated
              ? new Date(m.at).toLocaleString([], {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })
              : new Date(m.at).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
          </time>
          {report &&
            m.from !== me &&
            (report.done.has(m.id) ? (
              <small className="message-reported">Reported</small>
            ) : (
              <button
                type="button"
                className="quiet-link message-report"
                aria-haspopup="dialog"
                aria-label={`Report this message from ${nameOf(m.from)}`}
                onClick={() => report.open(m)}
              >
                Report
              </button>
            ))}
        </article>
      ))}
    </div>
  );
}
