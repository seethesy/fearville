'use client';
import { useState } from 'react';
import { Users } from 'lucide-react';
import { TablePlayers } from '@/components/table-players';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { seatedText } from '@/lib/game/seat-order';
import { type TableContext } from './display.tsx';

/**
 * The Storyteller's seated count in the lobby's banner ("12 seated"). A tap
 * opens everyone in seat order, read-only; Manage players opens the Lobby
 * tab, where seats change and players are removed.
 */
export function SeatedChip({
  game,
  refresh,
  tab,
  setActiveTab,
}: Pick<TableContext, 'game' | 'refresh' | 'tab' | 'setActiveTab'>) {
  const [open, setOpen] = useState(false);
  if (!game.host || game.phase !== 'lobby' || !game.players.length) return null;
  const text = seatedText(game.players);
  return (
    <>
      <button
        type="button"
        className="phase-seated"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Users aria-hidden="true" />
        {text}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="action-dialog seated-dialog">
          <DialogHeader>
            <DialogTitle>Players</DialogTitle>
            <DialogDescription>{text}</DialogDescription>
          </DialogHeader>
          <TablePlayers game={game} refresh={refresh} mode="view" />
          <div className="actions">
            {tab !== 'flow' && (
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setOpen(false);
                  setActiveTab('flow');
                }}
              >
                Manage players
              </button>
            )}
            <button
              type="button"
              className="primary"
              onClick={() => setOpen(false)}
            >
              Done
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
