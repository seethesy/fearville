'use client';
// The role list behind a player's role guess: the shared sheet of role tiles,
// leaving out the roles this player has ruled out, with "No guess" at its foot.
import { useState } from 'react';
import { guessableRoles } from '@/lib/game/notebook';
import type { Notebook } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { PlayerAvatar } from '@/components/player-avatar';
import { RoleSheet } from '@/components/role-sheet';

type Seat = GameView['players'][number];

export function RoleGuessDialog({
  game,
  player,
  notes,
  onPick,
  onClose,
}: {
  game: GameView;
  player: Seat | null;
  notes: Notebook;
  onPick: (player: string, role: string) => void;
  onClose: () => void;
}) {
  // The sheet keeps its player while it slides away.
  const [shown, setShown] = useState(player);
  if (player && player !== shown) setShown(player);
  const current = shown ? (notes.players[shown.id]?.role ?? '') : '';
  const { listed, hidden } = guessableRoles(
    game.script,
    notes,
    current,
    game.formerRoles,
  );
  return (
    <RoleSheet
      open={!!player}
      onClose={onClose}
      title={shown && `${shown.name}’s role`}
      lead={
        shown && (
          <PlayerAvatar
            avatar={shown.avatar}
            backdrop={shown.backdrop}
            id={shown.id}
            dead={!shown.alive}
          />
        )
      }
      label={`Role for ${shown?.name ?? ''}`}
      roles={listed}
      value={current}
      none="No guess"
      onPick={(value) => shown && onPick(shown.id, value)}
    >
      {hidden > 0 && (
        <p className="muted notes-hidden-count">
          {hidden === 1
            ? '1 ruled out role is hidden.'
            : `${hidden} ruled out roles are hidden.`}
        </p>
      )}
    </RoleSheet>
  );
}
