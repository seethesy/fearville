'use client';
import type { GameView } from '@/lib/game/view';

/** The one warning an Online Play table gets before a timed Discovery is
 * over. With a human Storyteller it ends when they start the discussion. */
export function DiscoveryWarning({ game }: { game: GameView }) {
  if (!game.online?.warning) return null;
  return (
    <output className="notice discovery-warning">
      <span>
        {game.automatic
          ? 'Discovery ends in under 30 seconds. Houses close and everyone returns to the Village Square.'
          : 'Discovery is almost over. When the Storyteller starts the discussion, houses close and everyone returns to the Village Square.'}
      </span>
    </output>
  );
}
