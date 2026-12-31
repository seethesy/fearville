'use client';
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import type { GameView } from '@/lib/game/view';
import { houseChannel, SQUARE } from '@/lib/game/online';
import type { TextTransport } from '@/lib/game/online/text';
import { Houses } from './houses.tsx';
import { ListeningStatus } from './listening.tsx';
import {
  ConductReportDialog,
  MessageReportDialog,
  type ReportedMessage,
} from './report.tsx';
import { SquareChat } from './square-chat.tsx';
import { TableControls } from './table-controls.tsx';
import { housePane, SQUARE_WORDS, squarePane } from './status.ts';
import { VoicePanel } from './voice-panel.tsx';

/**
 * Counts the times the page was put away (a navigation, the browser's
 * back-forward cache). A house conversation keyed with it is taken off the
 * page before the page is, so going back shows nothing of it.
 */
function usePutAway() {
  const [times, setTimes] = useState(0);
  useEffect(() => {
    const away = () => flushSync(() => setTimes((n) => n + 1));
    window.addEventListener('pagehide', away);
    return () => window.removeEventListener('pagehide', away);
  }, []);
  return times;
}

/**
 * The Village Square: the one public conversation of an Online Play table.
 * While the seat is in a house on this connection, the house's private
 * conversation stands in the Square's place under the directory. The
 * Storyteller's controls over the table's conversations lead the pane.
 * `session` is the open connection's id, which a house visit belongs to.
 */
export function VillageSquare({
  game,
  session,
  connected,
  active,
  text,
}: {
  game: GameView;
  session?: string;
  connected: boolean;
  /** The Square is on screen. */
  active: boolean;
  text: TextTransport;
}) {
  // The table's word on the account's mute, which the view does not carry.
  const [muted, setMuted] = useState(false);
  const putAway = usePutAway();
  // The one message being reported. It is held here, above the
  // conversation, so a report opened before a visit ended can still be
  // sent; it goes when the dialog closes and when the page is put away.
  const [reporting, setReporting] = useState<{
    message: ReportedMessage;
    putAway: number;
  } | null>(null);
  // The marks of the copies this reader reported, never their words.
  const [reported, setReported] = useState<ReadonlySet<string>>(new Set());
  const [conduct, setConduct] = useState<{ about?: string } | null>(null);
  const online = game.online;
  // An account's mute ends without the view changing. While the pane says
  // the account is muted and the seat reads the Square, ask the table
  // again each minute.
  const asking =
    muted && online?.square.history ? online.transcript : undefined;
  useEffect(() => {
    if (!asking) return;
    const timer = setInterval(() => {
      void fetch(
        '/api/table/square?' + new URLSearchParams({ transcript: asking }),
        { cache: 'no-store' },
      )
        .then(async (response) => {
          if (!response.ok) return;
          const page = (await response.json()) as { muted?: boolean };
          if (page.muted === false) setMuted(false);
        })
        .catch(() => undefined);
    }, 60_000);
    return () => clearInterval(timer);
  }, [asking]);
  if (!online) return null;
  const { status, reading, speaking } = squarePane(online, muted);
  const house = housePane(online, game.me, session, muted);
  // Someone at the table: the Storyteller or a player who has not left.
  const participant = online.place !== 'none' || online.square.history;
  const report = (message: ReportedMessage) =>
    setReporting({ message, putAway });
  return (
    <section className="panel village-square" aria-labelledby="square-title">
      <header>
        <h2 id="square-title">Village Square</h2>
        {/* A seat that reads but cannot speak finds this line where the
            composer would be. */}
        {(speaking || !reading) && (
          <p className="hint">
            <output>{status}</output>
          </p>
        )}
      </header>
      <ListeningStatus game={game} />
      {game.host && <TableControls game={game} connected={connected} />}
      <Houses
        game={game}
        session={session}
        connected={connected}
        onReportConduct={(about) => setConduct({ about })}
      />
      <VoicePanel game={game} session={session} />
      {house ? (
        // What was said in a house is held by this component alone. Its key
        // is the visit, so leaving, entering again, a new connection, the
        // house closing and the end of Discovery each drop the messages,
        // the draft and any send without an answer.
        <SquareChat
          key={`${house.visit}:${putAway}`}
          game={game}
          channel={houseChannel(house.house)}
          transcript={online.transcript}
          keeps={false}
          visit={house.visit}
          words={house.words}
          status={house.status}
          connected={connected}
          session={session}
          active={active}
          text={text}
          onMuted={setMuted}
          onReport={report}
          reported={reported}
        />
      ) : (
        reading && (
          <SquareChat
            key={online.transcript}
            game={game}
            channel={SQUARE}
            transcript={online.transcript}
            keeps
            words={SQUARE_WORDS}
            status={speaking ? undefined : status}
            connected={connected}
            session={session}
            active={active}
            text={text}
            onMuted={setMuted}
            onReport={report}
            reported={reported}
          />
        )
      )}
      {participant && (
        <p className="square-conduct">
          <button
            type="button"
            className="quiet-link"
            aria-haspopup="dialog"
            onClick={() => setConduct({})}
          >
            Report someone’s conduct
          </button>
        </p>
      )}
      {reporting?.putAway === putAway && (
        <MessageReportDialog
          code={game.code}
          message={reporting.message}
          onClose={() => setReporting(null)}
          onSent={(id) => setReported((ids) => new Set(ids).add(id))}
        />
      )}
      {conduct && (
        <ConductReportDialog
          game={game}
          about={conduct.about}
          onClose={() => setConduct(null)}
        />
      )}
    </section>
  );
}
