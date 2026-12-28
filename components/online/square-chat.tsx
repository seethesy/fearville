'use client';
import { useEffect, useId, useRef, useState } from 'react';
import type { GameView } from '@/lib/game/view';
import {
  hearsText,
  mergeText,
  refreshText,
  TEXT_LIMIT,
  type TextMessage,
  type TextPage,
  type TextTransport,
  reportMark,
} from '@/lib/game/online/text';
import { MakeClaim, TakeBack, type SayClaim } from './claims.tsx';
import type { ReportedMessage } from './report.tsx';
import {
  announcements,
  HOUSE_REPORT_WARNING,
  speakerName,
  type ChatWords,
} from './status.ts';
import { TextFeed } from './text-feed.tsx';

const NONE_REPORTED: ReadonlySet<string> = new Set();

type Loaded = TextPage & { send: boolean; muted: boolean };

/** One page of the conversation's history, as the table allows this seat. */
async function loadPage(
  channel: string,
  transcript: string,
  before?: number,
  signal?: AbortSignal,
): Promise<Loaded> {
  const params = new URLSearchParams({
    channel,
    transcript,
    ...(before ? { before: String(before) } : {}),
  });
  const response = await fetch('/api/table/square?' + params, {
    cache: 'no-store',
    signal,
  });
  const data = (await response.json()) as Loaded & { error?: string };
  if (!response.ok)
    throw Error(data.error || 'Could not load the conversation.');
  return data;
}

/**
 * One Online Play conversation as text: what was said, live and from the
 * table's history, and a composer that says who will read the message.
 * The table decides everything; this shows what it sends and what it
 * answers. Messages, the draft and a send without its answer live in this
 * component's state alone, so its `key` decides what a reader still has:
 * the transcript for the Village Square, the visit for a house.
 */
export function SquareChat({
  game,
  channel,
  transcript,
  keeps,
  visit,
  words,
  status,
  connected,
  session,
  active,
  text,
  onMuted,
  onReport,
  reported = NONE_REPORTED,
}: {
  game: GameView;
  /** The conversation: the Village Square, or a house. */
  channel: string;
  transcript: string;
  /** The conversation keeps what was said, so there is history to load. */
  keeps: boolean;
  /**
   * In a house: this seat's visit. Messages are sent in its name, and only
   * copies the table made for it are shown.
   */
  visit?: string;
  words: ChatWords;
  /** Why this seat cannot speak here now. It stands in for the composer. */
  status?: string;
  connected: boolean;
  /** The open connection's id: a new one means text may have been missed. */
  session?: string;
  /** The conversation is on screen. */
  active: boolean;
  text: TextTransport;
  /** The table's word on the account's mute, which the view does not carry. */
  onMuted?: (muted: boolean) => void;
  /**
   * The reader chose a message to report. A house message goes as the very
   * frame the table delivered, since nothing else can show it was said.
   */
  onReport?: (message: ReportedMessage) => void;
  /** The marks (`reportMark`) of the copies this reader has reported. */
  reported?: ReadonlySet<string>;
}) {
  const [items, setItems] = useState<TextMessage[]>([]);
  const [before, setBefore] = useState<number | null>(null);
  // The connection the newest page was loaded for, and how that went.
  const [newest, setNewest] = useState<{ key: string; error: string } | null>(
    null,
  );
  const [older, setOlder] = useState({ busy: false, error: '' });
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  // A message sent and not yet answered keeps its id, so sending the same
  // words again is the same message.
  const unanswered = useRef<{ id: string; text: string } | null>(null);
  // The same for a claim, by what it claims.
  const unansweredClaim = useRef<{ id: string; claim: string } | null>(null);
  const [takingBack, setTakingBack] = useState<TextMessage | null>(null);
  const claimButton = useRef<HTMLButtonElement>(null);
  // Counts the newest pages loaded. An older page asked for before one of
  // them belongs to what the reader held then, and is dropped.
  const refreshes = useRef(0);
  const audience = useId();
  // History waits until the conversation is first opened.
  const [opened, setOpened] = useState(active);
  if (active && !opened) setOpened(true);
  // The last connection that was open: a new one means text may be missing.
  const [link, setLink] = useState(session);
  if (session && session !== link) setLink(session);
  const wanted = keeps && opened ? (link ?? 'offline') : null;

  // The newest page, when the conversation opens, on a return to it and on
  // every new connection: whatever was said while this seat was away.
  useEffect(() => {
    if (wanted === null) return;
    const controller = new AbortController();
    void loadPage(channel, transcript, undefined, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        refreshes.current++;
        setItems((held) => refreshText(held, data.items));
        setBefore(data.before);
        setNewest({ key: wanted, error: '' });
        onMuted?.(data.muted);
        // A message whose answer was lost is in the page: it was sent.
        const sent = unanswered.current;
        if (sent && data.items.some((m) => m.id === sent.id)) {
          unanswered.current = null;
          setDraft((old) => (old.trim() === sent.text ? '' : old));
          setError('');
        }
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted)
          setNewest({
            key: wanted,
            error:
              e instanceof Error
                ? e.message
                : 'Could not load the conversation.',
          });
      });
    return () => controller.abort();
  }, [wanted, channel, transcript, onMuted]);

  // What the table passes on while this connection hears the conversation.
  useEffect(
    () =>
      text.listen((frame) => {
        if (hearsText(frame, { channel, transcript, visit }))
          setItems((held) => mergeText(held, [frame.message]));
      }),
    [text, channel, transcript, visit],
  );

  async function loadOlder() {
    if (before === null || older.busy) return;
    setOlder({ busy: true, error: '' });
    const asked = refreshes.current;
    try {
      const data = await loadPage(channel, transcript, before);
      // The newest page was loaded again meanwhile and older text was
      // dropped: this page would leave a gap above it. Paging back starts
      // again from the new cursor.
      if (asked !== refreshes.current) {
        setOlder({ busy: false, error: '' });
        return;
      }
      setItems((held) => mergeText(held, data.items));
      setBefore(data.before);
      setOlder({ busy: false, error: '' });
    } catch (e) {
      setOlder({
        busy: false,
        error:
          e instanceof Error ? e.message : 'Could not load older messages.',
      });
    }
  }

  async function send() {
    const said = draft.trim();
    if (!said || sending || !connected) return;
    setSending(true);
    setError('');
    const message =
      unanswered.current?.text === said
        ? unanswered.current
        : { id: crypto.randomUUID(), text: said };
    unanswered.current = message;
    const ack = await text.say({
      channel,
      transcript,
      id: message.id,
      text: said,
      ...(visit ? { visit } : {}),
    });
    setSending(false);
    if (ack.ok && ack.message) {
      const kept = ack.message;
      unanswered.current = null;
      setDraft('');
      setItems((held) => mergeText(held, [kept]));
      return;
    }
    setError(ack.error || 'Message was not sent. Try again.');
    if (ack.muted) onMuted?.(true);
  }

  const sayClaim: SayClaim = async (claim) => {
    const key = JSON.stringify(claim);
    const { id } = (unansweredClaim.current =
      unansweredClaim.current?.claim === key
        ? unansweredClaim.current
        : { id: crypto.randomUUID(), claim: key });
    const ack = await text.say({ channel, transcript, id, text: '', claim });
    if (ack.muted) onMuted?.(true);
    if (!ack.ok || !ack.message)
      return ack.error || 'That was not said. Try again.';
    const kept = ack.message;
    unansweredClaim.current = null;
    setItems((held) => mergeText(held, [kept]));
    return '';
  };
  // Claims are made in the Village Square alone, and by day.
  const claims = keeps && !status && !!game.online?.square.claims;
  // The question goes with the day, and the next one does not bring it back.
  if (takingBack && !claims) setTakingBack(null);

  // A seat the viewer blocked is not shown, whatever arrived.
  const shown = items.filter((m) => !game.blockedChatSenders?.includes(m.from));
  return (
    <>
      <TextFeed
        label={words.log}
        items={shown}
        me={game.me}
        nameOf={(seat) => speakerName(game.players, seat)}
        live={active}
        loading={wanted !== null && newest?.key !== wanted}
        error={newest?.key === wanted ? newest.error : ''}
        empty={words.empty}
        announcements={announcements(game.messages)}
        older={
          before === null
            ? undefined
            : { ...older, load: () => void loadOlder() }
        }
        onTakeBack={claims ? setTakingBack : undefined}
        report={
          onReport && {
            done: reported,
            open: (m) =>
              onReport({
                id: reportMark(m),
                from: m.from,
                quote: {
                  name: speakerName(game.players, m.from),
                  text: m.text,
                },
                ...(keeps
                  ? {
                      target: { kind: 'square', transcript, messageId: m.id },
                    }
                  : {
                      target: {
                        kind: 'house',
                        frame: {
                          type: 'text',
                          channel,
                          transcript,
                          message: m,
                        },
                      },
                      warning: HOUSE_REPORT_WARNING,
                    }),
              }),
          }
        }
      />
      {status ? (
        <p className="hint chat-status">
          <output>{status}</output>
        </p>
      ) : (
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
          <label className="field">
            {words.label}
            <textarea
              rows={3}
              maxLength={TEXT_LIMIT}
              value={draft}
              disabled={sending}
              placeholder="Write a message…"
              aria-describedby={audience}
              onChange={(e) => setDraft(e.target.value)}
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
          <p className="hint chat-audience" id={audience}>
            {words.audience}
          </p>
          <div className="composer-actions">
            <small>
              {connected
                ? 'Enter to send · Shift+Enter for a new line'
                : 'Reconnecting — your draft is kept.'}
            </small>
            {claims && (
              <MakeClaim
                ref={claimButton}
                game={game}
                say={sayClaim}
                disabled={!connected}
              />
            )}
            <button
              className="primary"
              disabled={sending || !connected || !draft.trim()}
            >
              {sending ? 'Sending…' : words.send}
            </button>
          </div>
        </form>
      )}
      {takingBack && (
        <TakeBack
          message={takingBack}
          say={sayClaim}
          disabled={!connected}
          onClose={() => setTakingBack(null)}
          next={() => claimButton.current}
        />
      )}
    </>
  );
}
