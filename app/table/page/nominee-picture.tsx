'use client';
import { PlayerAvatar } from '@/components/player-avatar';
import { DoomedPlank } from '@/components/table-marks/marks';
import type { GameView } from '@/lib/game/view';

/** A nominated player's picture, with the Doomed plank across it while the
 * votes would execute them (`doomedPlayer`). */
export function NomineePicture({
  game,
  id,
  doomed,
}: {
  game: Pick<GameView, 'players'>;
  id: string;
  doomed: string;
}) {
  const player = game.players.find((p) => p.id === id);
  if (!player) return null;
  return (
    // A new nominee's picture starts without the last one's plank.
    <span className="nominee-picture" key={id}>
      <PlayerAvatar
        avatar={player.avatar}
        backdrop={player.backdrop}
        id={player.id}
        dead={!player.alive}
      />
      <DoomedPlank up={doomed === id} />
    </span>
  );
}
