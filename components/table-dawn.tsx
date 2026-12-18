'use client';
import { useState } from 'react';
import { PlayerAvatar } from './player-avatar';
import type { GameView } from '@/lib/game/view';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

/**
 * The dawn dialog: who died in the night, until the viewer continues.
 * `held` keeps it closed while the dawn's moments play
 * (app/table/page/moments.tsx), so it opens after them.
 */
export function TableDawn({
  game,
  held = false,
}: {
  game: GameView;
  held?: boolean;
}) {
  const announcement = game.dawnAnnouncement;
  const key = `fearville-dawn:${game.code}:${game.me}`;
  const [dismissed, setDismissed] = useState(() => {
    try {
      return typeof window === 'undefined'
        ? ''
        : (localStorage.getItem(key) ?? '');
    } catch {
      return '';
    }
  });
  const dismiss = () => {
    if (!announcement) return;
    setDismissed(announcement.id);
    try {
      localStorage.setItem(key, announcement.id);
    } catch {
      /* Memory fallback. */
    }
  };
  return (
    <Dialog
      open={
        !held && !!announcement?.names.length && dismissed !== announcement.id
      }
      onOpenChange={(open) => {
        if (!open) dismiss();
      }}
    >
      <DialogContent className="action-dialog">
        <DialogHeader>
          <DialogTitle>Dawn · Night {announcement?.night}</DialogTitle>
          <DialogDescription>
            The town wakes to discover who died during the night.
          </DialogDescription>
        </DialogHeader>
        <div className="death-announcement" key={announcement?.id}>
          {announcement?.names.map((name, i) => {
            const player = game.players.find(
              (p) => p.id === announcement.playerIds?.[i],
            );
            return (
              <div
                className="farewell-player"
                key={announcement.playerIds?.[i] ?? i}
              >
                <div className="cosmetic-preview-stage">
                  <PlayerAvatar
                    avatar={player?.avatar}
                    id={player?.id ?? name}
                    dead
                  />
                </div>
                <h2>{name}</h2>
              </div>
            );
          })}
        </div>
        <p>Died during the night.</p>
        <button className="primary full" onClick={dismiss}>
          Continue to the town
        </button>
      </DialogContent>
    </Dialog>
  );
}
