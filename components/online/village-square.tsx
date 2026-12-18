'use client';
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import type { GameView } from '@/lib/game/view';
import { houseChannel, SQUARE } from '@/lib/game/online';
import type { TextTransport } from '@/lib/game/online/text';
import { Houses } from './houses.tsx';
import { SquareChat } from './square-chat.tsx';
import { housePane, SQUARE_WORDS, squarePane } from './status.ts';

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
 * conversation stands in the Square's place under the directory.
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
  const online = game.online;
  if (!online) return null;
  const { status, reading, speaking } = squarePane(online, muted);
  const house = housePane(online, game.me, session, muted);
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
      <Houses game={game} session={session} connected={connected} />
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
          />
        )
      )}
    </section>
  );
}
