'use client';
import type { GameView } from '@/lib/game/view';
import { squareStatus } from './status.ts';
import { Houses } from './houses.tsx';

/**
 * The Village Square: the one public conversation of an Online Play table.
 * `session` is the open connection's id, which a house visit belongs to.
 */
export function VillageSquare({
  game,
  session,
  connected,
}: {
  game: GameView;
  session?: string;
  connected: boolean;
  /** The Square is on screen. */
  active: boolean;
}) {
  const online = game.online;
  if (!online) return null;
  return (
    <section className="panel village-square" aria-labelledby="square-title">
      <header>
        <h2 id="square-title">Village Square</h2>
        <p className="hint">
          <output>{squareStatus(online)}</output>
        </p>
      </header>
      <Houses game={game} session={session} connected={connected} />
    </section>
  );
}
