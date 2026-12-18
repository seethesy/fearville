'use client';
import { useEffect, useRef } from 'react';
import { reportMark, type TextMessage } from '@/lib/game/online/text';
import { feedEntries, type Announcement } from './status.ts';

const NO_ANNOUNCEMENTS: readonly Announcement[] = [];

/**
 * The messages of an Online Play conversation, oldest first, in a log that
 * scrolls inside itself and stays at the newest message while the reader is
 * there. The Storyteller's announcements stand among them by time, marked
 * as announcements: they belong to no conversation.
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
  announcements = NO_ANNOUNCEMENTS,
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
  /** The Storyteller's table-wide announcements of this game. */
  announcements?: readonly Announcement[];
}) {
  const feed = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const entries = feedEntries(items, announcements, !!older);
  const last = entries.at(-1)?.key;
  const time = (at: number) => (
    <time dateTime={new Date(at).toISOString()}>
      {dated
        ? new Date(at).toLocaleString([], {
            dateStyle: 'medium',
            timeStyle: 'short',
          })
        : new Date(at).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}
    </time>
  );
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
      {entries.map((entry) => {
        if ('announcement' in entry)
          return (
            <article key={entry.key} className="chat-bubble announcement">
              <small>Storyteller announcement</small>
              <p>{entry.announcement.text}</p>
              {time(entry.announcement.at)}
            </article>
          );
        const m = entry.message;
        return (
          <article
            key={entry.key}
            className={`chat-bubble ${m.from === me ? 'outgoing' : 'incoming'}`}
          >
            <small>{m.from === me ? 'You' : nameOf(m.from)}</small>
            <p>{m.text}</p>
            {time(m.at)}
            {report &&
              m.from !== me &&
              (report.done.has(reportMark(m)) ? (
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
        );
      })}
    </div>
  );
}
