'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bookmark, Megaphone } from 'lucide-react';
import { PlayerAvatar } from '@/components/player-avatar';
import { StorytellerPicture } from '@/components/storyteller-face';
import { useMessagePreferences } from './message-preferences';
import { role } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { ReportDialog } from '@/components/social/report-dialog';
import { useAccount } from '@/components/hub/account-context';
import { useOlderFeed } from '@/hooks/use-older-feed';
import { useTableActions } from '@/hooks/use-table-actions';
import { playSound } from '@/components/hub/sound';
import { useDeeperPage } from '@/hooks/use-page-motion';
import { Composer, Conversation } from './messages/conversation';
import { Letter, Letters, ShortTime } from './messages/letter';
import {
  conversationRows,
  firstLine,
  playerConversation,
  playerRows,
  type PlayerConversation,
} from './message-threads';

type Message = GameView['messages'][number];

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
  /**
   * The open conversation, empty while the list shows: a player's id or
   * `all` for the Storyteller; `host`, `all` or `channel` for a player.
   */
  recipient: string;
  onRecipient: (id: string) => void;
  online: boolean;
  refresh: () => Promise<void>;
  active: boolean;
  /** A phone shows the list or one conversation, not both. */
  compact?: boolean;
}) {
  const actionFetch = useTableActions();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const { prefs, update } = useMessagePreferences(game.code, game.me);
  const retry = useRef<{ to: string; text: string; id: string } | null>(null);
  // Counts the reader's own sent messages, which bring the end into view.
  const [sent, setSent] = useState(0);
  const [reporting, setReporting] = useState<{
    id: string;
    from: string;
  } | null>(null);
  const { state: account } = useAccount();
  const older = useOlderFeed<Message>(
    'messages',
    game.feeds?.messages ?? null,
    game.sandboxHost && !game.host ? game.me : undefined,
    `${game.phase}:${game.channel?.id ?? ''}`,
  );
  // A table the AI Storyteller runs names it, and takes no messages to it.
  const storyteller = game.storyteller ? game.hostName : 'Storyteller';
  // What is open now. The Medium's channel closes at dawn, and a Sandbox
  // table can be looked at as someone else.
  const open = (
    game.host
      ? recipient === 'all' || game.players.some((p) => p.id === recipient)
      : ['host', 'all', ...(game.channel ? ['channel'] : [])].includes(
          recipient,
        )
  )
    ? recipient
    : '';
  const to = open;
  const player = game.players.find((p) => p.id === to);
  const title =
    to === 'all'
      ? game.host
        ? 'Announcements to everyone'
        : 'Announcements'
      : game.host
        ? (player?.name ?? 'Choose a player')
        : to === 'channel'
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
      : playerConversation(m) === to,
  );
  const sender = (id: string) =>
    game.players.find((p) => p.id === id)?.name ?? storyteller;
  const last = messages.at(-1)?.id;
  // The Storyteller's conversations, unread first, then the most recent.
  const rows = game.host ? conversationRows(game.players, combined, prefs) : [];
  const mailRows = game.host
    ? []
    : playerRows(game.me, !!game.channel, combined, prefs.read);
  const closed = player?.departed
    ? 'This player has left. Their conversation is kept for reference.'
    : !game.host && game.storyteller && to !== 'channel'
      ? 'The AI Storyteller reads no messages, so there is nothing to send here.'
      : !game.host && to === 'all'
        ? 'Only the Storyteller writes here.'
        : '';
  const listScroll = useRef(0);
  const restoreList = useRef(false);
  const threadRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLElement>(null);
  // The conversation last opened, for focus on the way back to the list.
  const opened = useRef('');
  useEffect(() => {
    if (open) opened.current = open;
  }, [open]);
  // A phone opens a conversation as a deeper page, and Back returns to the
  // list; the layout effect below keeps their scroll.
  useDeeperPage(
    compact && active && !!open,
    () => (open ? threadRef.current : listRef.current),
    {
      scroll: false,
      returnTo: () =>
        listRef.current?.querySelector<HTMLElement>(
          `[data-thread="${CSS.escape(opened.current)}"]`,
        ),
    },
  );
  const firstRow = game.host ? rows[0]?.id : 'host';
  // A PC shows a thread beside the list: open the top one once.
  useEffect(() => {
    if (active && !compact && !open && firstRow) onRecipient(firstRow);
  }, [active, compact, open, firstRow, onRecipient]);
  // On a phone Back returns to the list where it was left.
  useLayoutEffect(() => {
    if (!compact || !active || open || !restoreList.current) return;
    restoreList.current = false;
    window.scrollTo(0, listScroll.current);
  }, [compact, active, open]);
  useEffect(() => {
    if (!active || !to) return;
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
      setSent((n) => n + 1);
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
  // Everyone sees their conversations, then one of them. A phone shows one or
  // the other; a computer shows both side by side.
  const showList = !compact || !open;
  const openRow = (id: string) => {
    listScroll.current = window.scrollY;
    onRecipient(id);
    setError('');
  };
  const pinned = prefs.pins.includes(open);
  const everyone = (
    <span className="thread-everyone" aria-hidden="true">
      <Megaphone />
    </span>
  );
  const storytellerPicture = (
    <StorytellerPicture avatar={game.hostAvatar ?? ''} />
  );
  const channelSeat = game.players.find((p) => p.name === game.channel?.with);
  const letters = {
    host: {
      name: game.hostName,
      // "AI Storyteller" already says it.
      tag: /\bstoryteller\b/i.test(game.hostName) ? undefined : 'Storyteller',
      picture: storytellerPicture,
      empty: game.storyteller
        ? 'No messages yet'
        : 'You and the Storyteller can write here',
      note: game.storyteller
        ? 'What the AI Storyteller tells you alone'
        : undefined,
    },
    all: {
      name: 'Announcements',
      tag: undefined,
      picture: everyone,
      empty: game.storyteller
        ? 'No announcements yet'
        : 'Only the Storyteller writes here',
      note: 'Every player sees these',
    },
    channel: {
      name: game.channel?.with ?? '',
      tag: 'Medium’s channel',
      picture: channelSeat && (
        <PlayerAvatar
          avatar={channelSeat.avatar}
          id={channelSeat.id}
          dead={!channelSeat.alive}
        />
      ),
      empty: 'Only the two of you can write here',
      note: 'Medium’s channel · Closes at dawn',
    },
  };
  const mail = game.host ? null : letters[to as PlayerConversation];
  const heading = (m: Message) =>
    m.kind === 'correction'
      ? 'Correction'
      : m.kind === 'info' && m.to !== 'all'
        ? 'Character information'
        : m.to === 'all' && to !== 'all'
          ? 'Announcement'
          : undefined;
  return (
    <div className="message-pages">
      {showList && game.host && (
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
                    aria-current={r.id === open ? 'true' : undefined}
                    onClick={() => openRow(r.id)}
                  >
                    {r.seat ? (
                      <PlayerAvatar
                        avatar={r.seat.avatar}
                        id={r.seat.id}
                        dead={!r.seat.alive}
                      />
                    ) : (
                      everyone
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
                      last && <ShortTime className="thread-time" at={last.at} />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
      {showList && !game.host && (
        <Letters ref={listRef}>
          {mailRows.map((r) => (
            <Letter
              key={r.id}
              {...letters[r.id]}
              id={r.id}
              last={r.last}
              mine={r.last?.from === game.me}
              unread={r.unread}
              current={!compact && r.id === open}
              onOpen={() => openRow(r.id)}
            />
          ))}
        </Letters>
      )}
      {open && (
        <Conversation
          ref={threadRef}
          label={title}
          title={
            mail?.name ?? (to === 'all' ? 'Everyone' : (player?.name ?? title))
          }
          note={
            mail
              ? [mail.tag && to === 'host' ? mail.tag : '', mail.note]
                  .filter(Boolean)
                  .join(' · ')
              : to === 'all'
                ? 'Every player sees this'
                : [
                    player?.role && role(player.role)?.name,
                    player?.departed && 'Left the table',
                  ]
                    .filter(Boolean)
                    .join(' · ')
          }
          picture={
            mail?.picture ??
            (player ? (
              <PlayerAvatar
                avatar={player.avatar}
                id={player.id}
                dead={!player.alive}
              />
            ) : (
              everyone
            ))
          }
          onBack={
            compact
              ? () => {
                  restoreList.current = true;
                  onRecipient('');
                  setError('');
                }
              : undefined
          }
          actions={
            game.host && (
              <button
                type="button"
                className="icon-button thread-pin"
                aria-label={pinned ? 'Unpin conversation' : 'Pin conversation'}
                aria-pressed={pinned}
                onClick={() =>
                  update((old) => ({
                    ...old,
                    pins: old.pins.includes(open)
                      ? old.pins.filter((id) => id !== open)
                      : [...old.pins, open],
                  }))
                }
              >
                <Bookmark aria-hidden="true" />
              </button>
            )
          }
          messages={messages}
          me={game.me}
          writer={(m) => sender(m.from)}
          heading={heading}
          empty={
            mail
              ? `${mail.empty}.`
              : to === 'all'
                ? 'Every player sees what you write here.'
                : `Only you and ${title} can write here.`
          }
          ending="Everyone can read these after the game."
          older={older}
          active={active}
          pinToNewest={sent}
          onReport={(m) => setReporting({ id: m.id, from: m.from })}
        >
          {closed ? (
            <p className="correspondence-note correspondence-closed">
              {closed}
            </p>
          ) : (
            <Composer
              label={to === 'all' ? 'Announcement' : `Message ${title}`}
              sendLabel={to === 'all' ? 'Send to everyone' : 'Send'}
              value={drafts[to] ?? ''}
              onChange={(text) => setDrafts((old) => ({ ...old, [to]: text }))}
              onSend={() => void send()}
              sending={sending}
              online={online}
              error={error}
            />
          )}
        </Conversation>
      )}
      {reportEl}
    </div>
  );
}
