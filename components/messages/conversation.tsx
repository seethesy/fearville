'use client';
import { useEffect, useRef, type ReactNode, type Ref } from 'react';
import { ArrowLeft, SendHorizontal } from 'lucide-react';
import { GlossaryText } from '@/components/glossary-text';
import type { GameView } from '@/lib/game/view';
import { ShortTime } from './letter';
import { MessageCardBody } from './message-card';
import { useThreadRoom } from './use-thread-room';

type Message = GameView['messages'][number];

/** The most a message may hold, and when the writer is told about it. */
export const MESSAGE_LIMIT = 4000;
const LIMIT_NEAR = 3600;

/**
 * One open conversation, for a player and for the Storyteller: who it is
 * with, its messages as scraps of paper with the newest in view, and the
 * writing field at the bottom of the screen, above the navigation bar or an
 * open keyboard. `children` is the field, or a line saying why there is none.
 */
export function Conversation({
  ref,
  label,
  title,
  note,
  picture,
  onBack,
  actions,
  messages,
  players,
  me,
  face,
  seen,
  seenBy,
  writer,
  heading,
  empty,
  ending,
  older,
  active,
  pinToNewest,
  onReport,
  children,
}: {
  ref: React.RefObject<HTMLElement | null>;
  /** The region's name. */
  label: string;
  title: string;
  /** Under the title: who this is at the table. */
  note?: ReactNode;
  picture: ReactNode;
  /** A phone shows one thing at a time; a computer has the list beside it. */
  onBack?: () => void;
  actions?: ReactNode;
  messages: Message[];
  /** The table's players, for the pictures of those a card names. */
  players: GameView['players'];
  me: string;
  /**
   * The picture of who wrote a message. It stands beside the last one of
   * several in a row from the same person. Without it the scraps have none.
   */
  face?: (m: Message) => ReactNode;
  /** The last of the reader's own messages the other person has read. */
  seen?: string;
  /** The other person's picture, under that message. */
  seenBy?: ReactNode;
  /** Who wrote a message, for a screen reader. */
  writer: (m: Message) => string;
  /** What a message is, printed on it, when it is more than chat and has no
   * card of its own. */
  heading: (m: Message) => string | undefined;
  /** Says who can write here while nothing has been written. */
  empty: string;
  /** Under the last message. */
  ending?: string;
  older: {
    before?: string | null;
    busy: boolean;
    error: string;
    load: () => Promise<void>;
  };
  active: boolean;
  /** Raised when the reader's own message should bring the end into view. */
  pinToNewest: number;
  onReport: (m: Message) => void;
  children: ReactNode;
}) {
  const feed = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const last = messages.at(-1)?.id;
  const toEnd = () => {
    if (nearBottom.current && feed.current)
      feed.current.scrollTop = feed.current.scrollHeight;
  };
  useThreadRoom(ref, active, toEnd);
  useEffect(() => {
    nearBottom.current = true;
    toEnd();
  }, [label, active, pinToNewest]);
  useEffect(toEnd, [last, seen]);
  return (
    <section className="correspondence" aria-label={label} ref={ref}>
      <header className="correspondence-head">
        {onBack && (
          <button
            type="button"
            className="icon-button"
            aria-label="Back to messages"
            onClick={onBack}
          >
            <ArrowLeft aria-hidden="true" />
          </button>
        )}
        {picture}
        <div className="correspondence-title">
          <h2>{title}</h2>
          {note && <div className="correspondence-who">{note}</div>}
        </div>
        {actions}
      </header>
      <div
        className="correspondence-feed"
        data-faces={!!face || undefined}
        ref={feed}
        role="log"
        aria-label="Conversation messages"
        aria-live={active ? 'polite' : 'off'}
        onScroll={() => {
          const el = feed.current;
          if (el)
            nearBottom.current =
              el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        {older.before && (
          <button
            className="secondary"
            disabled={older.busy}
            onClick={() => void older.load()}
          >
            {older.busy ? 'Loading…' : 'Load older messages'}
          </button>
        )}
        {older.error && (
          <p className="error" role="alert">
            {older.error}
          </p>
        )}
        {!messages.length && <p className="correspondence-note">{empty}</p>}
        {messages.map((m, i) => {
          const mine = m.from === me;
          const newest = messages[i + 1]?.from !== m.from;
          const kind = m.card?.title ?? heading(m);
          return (
            <div
              key={m.id}
              className="note-row"
              data-mine={mine || undefined}
              data-run={(!!face && !newest) || undefined}
            >
              <article
                className={mine ? 'note-scrap mine' : 'note-scrap'}
                data-card={!!m.card || undefined}
              >
                <span className="sr-only">{mine ? 'You' : writer(m)}</span>
                {kind && <strong>{kind}</strong>}
                {m.card ? (
                  <MessageCardBody card={m.card} players={players} />
                ) : (
                  <p>
                    {m.kind === 'info' ? (
                      <GlossaryText text={m.text} />
                    ) : (
                      m.text
                    )}
                  </p>
                )}
                <div className="note-foot">
                  {m.kind === 'chat' && !mine && (
                    <button
                      type="button"
                      className="note-report"
                      onClick={() => onReport(m)}
                    >
                      Report
                    </button>
                  )}
                  <ShortTime at={m.at} />
                </div>
              </article>
              {newest && face && <span className="note-face">{face(m)}</span>}
              {m.id === seen && (
                <span className="note-read">
                  <span className="sr-only">Read</span>
                  {seenBy}
                </span>
              )}
            </div>
          );
        })}
        {ending && messages.length > 0 && (
          <p className="correspondence-note">{ending}</p>
        )}
      </div>
      {children}
    </section>
  );
}

/** The writing field: Enter or the button sends, Shift+Enter adds a line. */
export function Composer({
  field,
  label,
  sendLabel = 'Send',
  value,
  onChange,
  onSend,
  sending,
  online,
  blocked = false,
  error,
}: {
  field?: Ref<HTMLTextAreaElement>;
  /** The field's name for a screen reader. */
  label: string;
  sendLabel?: string;
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  sending: boolean;
  online: boolean;
  /** Nobody is chosen to send it to yet. */
  blocked?: boolean;
  /** Why the last try failed; the text stays in the field. */
  error: string;
}) {
  const ready = online && !sending && !blocked && !!value.trim();
  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onSend();
      }}
    >
      {error && (
        <div className="composer-failed">
          <p className="error" role="alert">
            {error}
          </p>
          <button type="submit" className="quiet-link" disabled={!ready}>
            Try again
          </button>
        </div>
      )}
      {!online && (
        <p className="correspondence-note">Reconnecting. Your draft is kept.</p>
      )}
      {value.length >= LIMIT_NEAR && (
        <output className="correspondence-note">
          {value.length.toLocaleString()} of {MESSAGE_LIMIT.toLocaleString()}{' '}
          characters
        </output>
      )}
      <div className="composer-field">
        <textarea
          ref={field}
          aria-label={label}
          rows={1}
          maxLength={MESSAGE_LIMIT}
          value={value}
          readOnly={sending}
          placeholder="Write a message"
          enterKeyHint="send"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === 'Enter' &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              if (ready) onSend();
            }
          }}
        />
        <button
          type="submit"
          className="icon-button"
          aria-label={sending ? 'Sending' : sendLabel}
          disabled={!ready}
          // The field keeps focus, so a phone's keyboard stays open.
          onPointerDown={(e) => e.preventDefault()}
        >
          <SendHorizontal aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}
