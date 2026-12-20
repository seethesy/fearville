'use client';
import { GlossaryText } from '@/components/glossary-text';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Bookmark, Megaphone } from 'lucide-react';
import { PlayerAvatar } from '@/components/player-avatar';
import { useMessagePreferences } from './message-preferences';
import { role } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { ReportDialog } from '@/components/social/report-dialog';
import { useAccount } from '@/components/hub/account-context';
import { useOlderFeed } from '@/hooks/use-older-feed';
import { useTableActions } from '@/hooks/use-table-actions';
import { playSound } from '@/components/hub/sound';
import { useDeeperPage } from '@/hooks/use-page-motion';
import { conversationRows, firstLine } from './message-threads';

export function TableMessages({
  game,
  recipient,
  onRecipient,
  online,
  refresh,
  active,
  compact = false,
}: {
  game: GameView;
  /** The Storyteller's open conversation; empty while the list shows. */
  recipient: string;
  onRecipient: (id: string) => void;
  online: boolean;
  refresh: () => Promise<void>;
  active: boolean;
  /** A phone: the Storyteller sees the list or one thread, not both. */
  compact?: boolean;
}) {
  const actionFetch = useTableActions();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const { prefs, update } = useMessagePreferences(game.code, game.me);
  const retry = useRef<{ to: string; text: string; id: string } | null>(null);
  const feed = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const [thread, setThread] = useState<'host' | 'channel'>('host');
  const [reporting, setReporting] = useState<{
    id: string;
    from: string;
  } | null>(null);
  const { state: account } = useAccount();
  const older = useOlderFeed<GameView['messages'][number]>(
    'messages',
    game.feeds?.messages ?? null,
    game.sandboxHost && !game.host ? game.me : undefined,
    `${game.phase}:${game.channel?.id ?? ''}`,
  );
  // A table the AI Storyteller runs names it, and takes no messages to it.
  const storyteller = game.storyteller ? game.hostName : 'Storyteller';
  const inChannel = !game.host && thread === 'channel' && !!game.channel;
  const to = game.host ? recipient : inChannel ? 'channel' : 'host';
  const player = game.players.find((p) => p.id === to);
  const title =
    to === 'all'
      ? 'Announcements to everyone'
      : game.host
        ? (player?.name ?? 'Choose a player')
        : inChannel
          ? `Channel with ${game.channel!.with}`
          : storyteller;
  const combined = [...older.items, ...game.messages]
    .filter(
      (m) => !(m.kind === 'chat' && game.blockedChatSenders?.includes(m.from)),
    )
    .filter(
      (m) =>
        !m.to.startsWith('channel:') ||
        (game.phase === 'night' &&
          (game.host || m.to === 'channel:' + game.channel?.id)),
    )
    .filter((m, i, all) => all.findIndex((x) => x.id === m.id) === i);
  const messages = combined.filter((m) =>
    game.host
      ? to === 'all'
        ? m.to === 'all'
        : m.to === to || m.from === to
      : inChannel === m.to.startsWith('channel:'),
  );
  const sender = (id: string) =>
    game.players.find((p) => p.id === id)?.name ?? storyteller;
  const last = messages.at(-1)?.id;
  // The Storyteller's conversations, unread first, then the most recent.
  const rows = game.host ? conversationRows(game.players, combined, prefs) : [];
  const listScroll = useRef(0);
  const restoreList = useRef(false);
  const threadRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLElement>(null);
  // The conversation last opened, for focus on the way back to the list.
  const opened = useRef('');
  useEffect(() => {
    if (recipient) opened.current = recipient;
  }, [recipient]);
  // A phone opens a conversation as a deeper page, and Back returns to the
  // list; the layout effect below keeps their scroll.
  useDeeperPage(
    game.host && compact && active && !!recipient,
    () => (recipient ? threadRef.current : listRef.current),
    {
      scroll: false,
      returnTo: () =>
        listRef.current?.querySelector<HTMLElement>(
          `[data-thread="${CSS.escape(opened.current)}"]`,
        ),
    },
  );
  const firstRow = rows[0]?.id;
  // A PC shows a thread beside the list: open the top one once.
  useEffect(() => {
    if (game.host && active && !compact && !recipient && firstRow)
      onRecipient(firstRow);
  }, [game.host, active, compact, recipient, firstRow, onRecipient]);
  // A phone shows a thread from its top, and Back returns to the list where
  // it was left.
  useLayoutEffect(() => {
    if (!game.host || !compact || !active) return;
    if (recipient) threadRef.current?.scrollIntoView({ block: 'start' });
    else if (restoreList.current) {
      restoreList.current = false;
      window.scrollTo(0, listScroll.current);
    }
  }, [game.host, compact, active, recipient]);
  useEffect(() => {
    if (!active) return;
    const mark = () => {
      if (document.hidden) return;
      const unread = messages
        .filter((m) => m.from !== game.me && !prefs.read.includes(m.id))
        .map((m) => m.id);
      if (unread.length)
        update((old) => ({
          ...old,
          read: [...new Set([...old.read, ...unread])],
        }));
    };
    const frame = requestAnimationFrame(mark);
    document.addEventListener('visibilitychange', mark);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', mark);
    };
  }, [active, to, last, messages, game.me, prefs.read, update]);
  useEffect(() => {
    nearBottom.current = true;
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [to, active]);
  useEffect(() => {
    if (nearBottom.current && feed.current)
      feed.current.scrollTop = feed.current.scrollHeight;
  }, [last]);
  async function send() {
    const text = (drafts[to] ?? '').trim();
    if (!text || sending || !online) return;
    setSending(true);
    setError('');
    const pending =
      retry.current?.to === to && retry.current.text === text
        ? retry.current
        : { to, text, id: crypto.randomUUID() };
    retry.current = pending;
    try {
      const r = await actionFetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'chat',
          to,
          text,
          messageId: pending.id,
        }),
      });
      const data = (await r.json()) as { error?: string };
      if (!r.ok) throw Error(data.error || 'Message was not sent. Try again.');
      retry.current = null;
      setDrafts((old) => ({ ...old, [to]: '' }));
      nearBottom.current = true;
      await refresh();
    } catch (e) {
      // A sent message makes no sound (the room must not hear who writes);
      // a failed one does, on the sender's device.
      playSound('error.action');
      setError(
        e instanceof Error
          ? e.message
          : 'Could not send. Your draft is saved; try again.',
      );
    } finally {
      setSending(false);
    }
  }
  const feedEl = (
    <div
      className="conversation-feed"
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
      {!messages.length && (
        <p className="muted">
          No messages yet. Say hello or send instructions below.
        </p>
      )}
      {messages.map((m) => (
        <article
          key={m.id}
          className={`chat-bubble ${m.from === game.me ? 'outgoing' : 'incoming'} ${m.kind !== 'chat' ? 'system-message' : ''}`}
        >
          <small>
            {m.to.startsWith('channel:')
              ? m.from === game.me
                ? 'You · Medium channel'
                : sender(m.from) + ' · Medium channel'
              : m.to === 'all'
                ? 'Announcement'
                : m.kind === 'correction'
                  ? 'Correction'
                  : m.kind === 'info'
                    ? 'Character information'
                    : m.from === game.me
                      ? 'You'
                      : game.host
                        ? player?.name
                        : 'Storyteller'}
          </small>
          <p>{m.kind === 'info' ? <GlossaryText text={m.text} /> : m.text}</p>
          <time dateTime={new Date(m.at).toISOString()}>
            {new Date(m.at).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </time>
          {m.kind === 'chat' && m.from !== game.me && (
            <button
              type="button"
              className="quiet-link message-report"
              onClick={() => setReporting({ id: m.id, from: m.from })}
            >
              Report
            </button>
          )}
        </article>
      ))}
    </div>
  );
  const composerEl = (
    <form
      className="message-composer"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {player?.departed ? (
        <p className="muted">
          This player has left. Their conversation is kept for reference.
        </p>
      ) : (
        <>
          <label className="field">
            {to === 'all' ? 'Announcement' : `Message ${title}`}
            <textarea
              aria-label={to === 'all' ? 'Announcement' : `Message ${title}`}
              rows={3}
              maxLength={4000}
              value={drafts[to] ?? ''}
              disabled={sending}
              placeholder="Write a message…"
              onChange={(e) =>
                setDrafts((old) => ({ ...old, [to]: e.target.value }))
              }
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
          </label>
          <div className="composer-actions">
            <small>
              {online
                ? 'Enter to send · Shift+Enter for a new line'
                : 'Reconnecting — your draft is kept.'}
            </small>
            <button
              className="primary"
              disabled={sending || !online || !(drafts[to] ?? '').trim()}
            >
              {sending
                ? 'Sending…'
                : to === 'all'
                  ? 'Send to everyone'
                  : 'Send'}
            </button>
          </div>
        </>
      )}
    </form>
  );
  const reportEl = (
    <>
      {reporting && (
        <ReportDialog
          open
          onOpenChange={(open) => !open && setReporting(null)}
          title="Report this message"
          target={{ kind: 'chat', messageId: reporting.id }}
          onBlock={
            account?.account
              ? async () => {
                  const r = await fetch('/api/social', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      action: 'blockSeat',
                      code: game.code,
                      player: reporting.from,
                    }),
                  });
                  const data = (await r.json()) as { error?: string };
                  if (!r.ok) throw Error(data.error || 'Unable to block.');
                  await refresh();
                }
              : undefined
          }
        />
      )}
    </>
  );
  if (!game.host)
    return (
      <div className="conversation-layout single-conversation">
        <section className="conversation" aria-label={title}>
          <header>
            <h2>{title}</h2>
            <p className="hint">
              Session messages are revealed to everyone in the recap after the
              game ends.
            </p>
            <p className="muted">
              {to === 'all'
                ? 'Messages here are visible to every player.'
                : inChannel
                  ? 'The Medium’s channel · closes at dawn'
                  : game.storyteller
                    ? 'What the AI Storyteller tells you alone · updates automatically'
                    : 'Private conversation · updates automatically'}
            </p>
            {!game.host && game.channel && (
              <fieldset className="short-choices" aria-label="Conversation">
                <button
                  type="button"
                  className="secondary"
                  aria-pressed={!inChannel}
                  onClick={() => setThread('host')}
                >
                  Storyteller
                </button>
                <button
                  type="button"
                  className="secondary"
                  aria-pressed={inChannel}
                  onClick={() => setThread('channel')}
                >
                  Channel with {game.channel.with}
                </button>
              </fieldset>
            )}
          </header>
          {feedEl}
          {game.storyteller && !inChannel ? (
            <p className="muted message-composer">
              The AI Storyteller reads no messages, so there is nothing to send
              here.
            </p>
          ) : (
            composerEl
          )}
        </section>
        {reportEl}
      </div>
    );
  // The Storyteller: the list of conversations, then one thread. A phone
  // shows one or the other; a PC shows both side by side.
  const showList = !compact || !recipient;
  const shown = rows.find((r) => r.id === recipient);
  const pinned = prefs.pins.includes(recipient);
  return (
    <div
      className="storyteller-messages"
      data-view={recipient ? 'thread' : 'list'}
    >
      {showList && (
        <nav
          className="panel thread-list"
          aria-label="Conversations"
          ref={listRef}
        >
          <ul>
            {rows.map((r) => {
              const last = r.last;
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    className="thread-row"
                    data-thread={r.id}
                    aria-current={r.id === recipient ? 'true' : undefined}
                    onClick={() => {
                      listScroll.current = window.scrollY;
                      onRecipient(r.id);
                      setError('');
                    }}
                  >
                    {r.seat ? (
                      <PlayerAvatar
                        avatar={r.seat.avatar}
                        id={r.seat.id}
                        dead={!r.seat.alive}
                      />
                    ) : (
                      <span className="thread-everyone" aria-hidden="true">
                        <Megaphone />
                      </span>
                    )}
                    <span className="thread-main">
                      <span className="thread-name">
                        <strong>{r.name}</strong>
                        {r.seat?.role && (
                          <small>{role(r.seat.role)?.name}</small>
                        )}
                        {r.seat?.departed && <small>Left the table</small>}
                      </span>
                      <span
                        className="thread-preview"
                        data-unread={r.unread ? '' : undefined}
                      >
                        {last
                          ? (last.from === game.me ? 'You: ' : '') +
                            firstLine(last.text)
                          : 'No messages yet'}
                      </span>
                    </span>
                    {r.unread > 0 ? (
                      <span
                        className="message-badge"
                        aria-label={`${r.unread} unread`}
                      >
                        {r.unread}
                      </span>
                    ) : (
                      last && (
                        <time
                          className="thread-time"
                          dateTime={new Date(last.at).toISOString()}
                        >
                          {new Date(last.at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </time>
                      )
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
      {recipient && (
        <section
          className="panel conversation thread-pane"
          aria-label={title}
          ref={threadRef}
        >
          <header className="thread-head">
            {compact && (
              <button
                type="button"
                className="thread-back"
                aria-label="Back to messages"
                onClick={() => {
                  restoreList.current = true;
                  onRecipient('');
                  setError('');
                }}
              >
                <ArrowLeft aria-hidden="true" />
              </button>
            )}
            {player ? (
              <PlayerAvatar
                avatar={player.avatar}
                id={player.id}
                dead={!player.alive}
              />
            ) : (
              <span className="thread-everyone" aria-hidden="true">
                <Megaphone />
              </span>
            )}
            <div className="thread-title">
              <h2>{shown?.name ?? title}</h2>
              <p className="muted">
                {to === 'all'
                  ? 'Every player sees this'
                  : [
                      player?.role && role(player.role)?.name,
                      player?.departed && 'Left the table',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
              </p>
            </div>
            <button
              type="button"
              className="thread-pin"
              aria-label={pinned ? 'Unpin conversation' : 'Pin conversation'}
              aria-pressed={pinned}
              onClick={() =>
                update((old) => ({
                  ...old,
                  pins: old.pins.includes(recipient)
                    ? old.pins.filter((id) => id !== recipient)
                    : [...old.pins, recipient],
                }))
              }
            >
              <Bookmark aria-hidden="true" />
            </button>
          </header>
          {feedEl}
          {composerEl}
        </section>
      )}
      {reportEl}
    </div>
  );
}
