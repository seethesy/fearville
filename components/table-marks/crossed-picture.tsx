'use client';
import { PlayerAvatar } from '@/components/player-avatar';

/** The picture of a player whose death the page tells of: gray, with the two
 * strokes the death announcement draws. The words beside it say it. */
export function CrossedPicture({
  player,
}: {
  player: { id: string; avatar?: string; backdrop?: string };
}) {
  return (
    <span className="crossed-picture">
      <PlayerAvatar
        id={player.id}
        avatar={player.avatar}
        backdrop={player.backdrop}
        dead
      />
      <span className="crossed-strokes" aria-hidden="true">
        <i />
        <i />
      </span>
    </span>
  );
}
