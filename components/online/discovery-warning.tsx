'use client';
import type { GameView } from '@/lib/game/view';

/**
 * The one warning an Online Play table gets before a timed Discovery ends.
 * It says nothing about who is in which house.
 */
export function DiscoveryWarning({ game }: { game: GameView }) {
  if (!game.online?.warning) return null;
  return (
    <output className="notice discovery-warning">
      <span>
        Discovery ends in under 30 seconds. Houses close and everyone returns to
        the Village Square.
      </span>
    </output>
  );
}
