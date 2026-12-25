'use client';
// The role list behind a player's role guess: "No guess", then the script's
// roles by role type, leaving out the roles this player has ruled out.
import { useState } from 'react';
import { guessableRoles } from '@/lib/game/notebook';
import type { Notebook } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { BubblePicker } from '@/components/bubble-picker';
import { PlayerAvatar } from '@/components/player-avatar';
import { Sheet } from '@/components/ui/sheet';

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
  const { listed, hidden } = guessableRoles(game.script, notes, current);
  return (
    <Sheet
      open={!!player}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={shown && `${shown.name}’s role`}
      lead={
        shown && (
          <span className="notes-avatar">
            <PlayerAvatar
              avatar={shown.avatar}
              id={shown.id}
              dead={!shown.alive}
            />
          </span>
        )
      }
    >
      {shown && (
        <BubblePicker
          inline
          kind="role"
          hideLabel
          label={`Role for ${shown.name}`}
          script={game.script}
          options={[
            { value: '', label: 'No guess' },
            ...listed.map((r) => ({ value: r.id, label: r.name })),
          ]}
          value={current}
          onChange={(value) => onPick(shown.id, value)}
        />
      )}
      {hidden > 0 && (
        <p className="muted notes-hidden-count">
          {hidden === 1
            ? '1 ruled out role is hidden.'
            : `${hidden} ruled out roles are hidden.`}
        </p>
      )}
    </Sheet>
  );
}
