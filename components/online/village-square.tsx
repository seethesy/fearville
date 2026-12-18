'use client';
import { useState } from 'react';
import type { GameView } from '@/lib/game/view';
import { SQUARE } from '@/lib/game/online';
import type { TextTransport } from '@/lib/game/online/text';
import { Houses } from './houses.tsx';
import { SquareChat } from './square-chat.tsx';
import { SQUARE_WORDS, squarePane } from './status.ts';

/**
 * The Village Square: the one public conversation of an Online Play table.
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
  const online = game.online;
  if (!online) return null;
  const { status, reading, speaking } = squarePane(online, muted);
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
      {reading && (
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
      )}
    </section>
  );
}
