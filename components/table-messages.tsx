'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bookmark, Megaphone } from 'lucide-react';
import { PlayerAvatar } from '@/components/player-avatar';
import { StorytellerPicture } from '@/components/storyteller-face';
import { useMessagePreferences } from './message-preferences';
import { CurseName } from '@/components/curse-mark';
import { CurseIcon, RoleIcon } from '@/components/role-icon';
import { curseDef, role } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { ReportDialog } from '@/components/social/report-dialog';
import { useAccount } from '@/components/hub/account-context';
import { useOlderFeed } from '@/hooks/use-older-feed';
import { useDeeperPage } from '@/hooks/use-page-motion';
import { Composer, Conversation } from './messages/conversation';
import { Letter, Letters } from './messages/letter';
import { MessageSeveral } from './messages/message-several';
import { useMarkRead } from './messages/use-mark-read';
import { useSendMessage } from './messages/use-send-message';
import {
  conversationRows,
  lastSeen,
  openMessages,
  playerConversation,
  playerRows,
  type PlayerConversation,
} from './message-threads';

type Message = GameView['messages'][number];

/** Who a player is to the Storyteller: role and curse, and whether they left. */
function SeatDuo({ player }: { player: GameView['players'][number] }) {
  const curse = curseDef(player.curse ?? '');
  return (
    <span className="seat-duo">
      {player.role && (
        <span className="chip">
          <RoleIcon role={player.role} />
          {role(player.role)?.name}
        </span>
      )}
      {curse && (
        <span className="chip is-curse">
          <CurseIcon curse={curse.id} />
          <CurseName curse={curse} />
        </span>
      )}
      {player.departed && <span className="chip">Left the table</span>}
    </span>
  );
}

/** The portrait of someone at the table: a player, or the Storyteller. */
function Face({ game, id }: { game: GameView; id: string }) {
  const seat = game.players.find((p) => p.id === id);
  return seat ? (
    <PlayerAvatar
      avatar={seat.avatar}
      backdrop={seat.backdrop}
      id={seat.id}
      dead={!seat.alive}
    />
  ) : (
    <PlayerAvatar
      avatar={game.hostAvatar}
      backdrop={game.hostBackdrop}
      id="host"
    />
  );
}

/** The writers' portraits. Announcements go from one to all and have none. */
const facesOf = (game: GameView, conversation: string) =>
  conversation === 'all'
    ? undefined
    : (m: Message) => <Face game={game} id={m.from} />;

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
  const mail = useSendMessage(refresh);
  const { prefs, update } = useMessagePreferences(game.code, game.me);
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
  const combined = openMessages(game, [
    ...older.items,
    ...game.messages,
  ]).filter((m, i, all) => all.findIndex((x) => x.id === m.id) === i);
  const messages = combined.filter((m) =>
    game.host
      ? to === 'all'
        ? m.to === 'all'
        : m.to === to || m.from === to
      : playerConversation(m) === to,
  );
  const sender = (id: string) =>
    game.players.find((p) => p.id === id)?.name ?? storyteller;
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
  useMarkRead({
    game,
    open: active ? to : '',
    messages,
    prefs,
    update,
  });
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
  };
  const pinned = prefs.pins.includes(open);
  const everyone = (
    <span className="thread-everyone" aria-hidden="true">
      <Megaphone />
    </span>
  );
  const storytellerPicture = (
    <StorytellerPicture
      avatar={game.hostAvatar ?? ''}
      backdrop={game.hostBackdrop}
    />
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
          backdrop={channelSeat.backdrop}
          id={channelSeat.id}
          dead={!channelSeat.alive}
        />
      ),
      empty: 'Only the two of you can write here',
      note: 'Medium’s channel · Closes at dawn',
    },
  };
  const letter = game.host ? null : letters[to as PlayerConversation];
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
        <div className="letter-pile">
          <MessageSeveral players={game.players} mail={mail} online={online} />
          <Letters ref={listRef} many>
            {rows.map((r) => (
              <Letter
                key={r.id}
                id={r.id}
                name={r.name}
                tag={r.seat?.departed ? 'Left the table' : undefined}
                picture={
                  r.seat ? (
                    <PlayerAvatar
                      avatar={r.seat.avatar}
                      backdrop={r.seat.backdrop}
                      id={r.seat.id}
                      dead={!r.seat.alive}
                    />
                  ) : (
                    everyone
                  )
                }
                last={r.last}
                mine={r.last?.from === game.me}
                empty="No messages yet"
                unread={r.unread}
                current={!compact && r.id === open}
                onOpen={() => openRow(r.id)}
              />
            ))}
          </Letters>
        </div>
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
            letter?.name ??
            (to === 'all' ? 'Everyone' : (player?.name ?? title))
          }
          note={
            letter
              ? [letter.tag && to === 'host' ? letter.tag : '', letter.note]
                  .filter(Boolean)
                  .join(' · ')
              : to === 'all'
                ? 'Every player sees this'
                : player && <SeatDuo player={player} />
          }
          picture={
            letter?.picture ??
            (player ? (
              <PlayerAvatar
                avatar={player.avatar}
                backdrop={player.backdrop}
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
          players={game.players}
          me={game.me}
          face={facesOf(game, to)}
          seen={lastSeen(game, to, messages)}
          seenBy={<Face game={game} id={to} />}
          writer={(m) => sender(m.from)}
          heading={heading}
          empty={
            letter
              ? `${letter.empty}.`
              : to === 'all'
                ? 'Every player sees what you write here.'
                : `Only you and ${title} can write here.`
          }
          ending="Everyone can read these after the game."
          older={older}
          active={active}
          pinToNewest={mail.sent}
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
              value={mail.draft(to)}
              onChange={(text) => mail.write(to, text)}
              onSend={() => void mail.send(to)}
              sending={mail.sending}
              online={online}
              error={mail.error(to)}
            />
          )}
        </Conversation>
      )}
      {reportEl}
    </div>
  );
}
