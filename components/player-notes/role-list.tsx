'use client';
// The role list behind a player's role guess: "No guess", then the script's
// roles by role type, leaving out the roles this player has ruled out. A
// bottom sheet on a phone and a centred dialog on a wider screen.
import { guessableRoles } from '@/lib/game/notebook';
import type { Notebook } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { BubblePicker } from '@/components/bubble-picker';
import { PlayerAvatar } from '@/components/player-avatar';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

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
  const current = player ? (notes.players[player.id]?.role ?? '') : '';
  const { listed, hidden } = guessableRoles(game.script, notes, current);
  return (
    <Dialog
      open={!!player}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="notes-role-dialog">
        {player && (
          <>
            <DialogHeader className="notes-role-head">
              <span className="notes-avatar">
                <PlayerAvatar
                  avatar={player.avatar}
                  id={player.id}
                  dead={!player.alive}
                />
              </span>
              <DialogTitle>{player.name}’s role</DialogTitle>
            </DialogHeader>
            <BubblePicker
              inline
              kind="role"
              hideLabel
              label={`Role for ${player.name}`}
              script={game.script}
              options={[
                { value: '', label: 'No guess' },
                ...listed.map((r) => ({ value: r.id, label: r.name })),
              ]}
              value={current}
              onChange={(value) => onPick(player.id, value)}
            />
            {hidden > 0 && (
              <p className="muted notes-hidden-count">
                {hidden === 1
                  ? '1 ruled out role is hidden.'
                  : `${hidden} ruled out roles are hidden.`}
              </p>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
