'use client';
import { useState } from 'react';
import { CrossedPicture } from './table-marks/crossed-picture';
import { CometLine } from './comet-line';
import type { GameView } from '@/lib/game/view';
import { useTutorialBlocker } from '@/components/tutorials/provider';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

/** Last night's deaths until this viewer has read them: once per dawn on a
 * device. */
export function useDawnNews(game: GameView) {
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
  const unread = !!announcement?.names.length && dismissed !== announcement.id;
  return {
    unread,
    dismiss: () => {
      if (!announcement) return;
      setDismissed(announcement.id);
      try {
        localStorage.setItem(key, announcement.id);
      } catch {
        /* Memory fallback. */
      }
    },
  };
}

/**
 * The dawn dialog: who died in the night, until the viewer continues.
 * `held` keeps it closed while the dawn's moments play
 * (app/table/page/moments.tsx), so it opens after them. A night in which no
 * one died has no dialog: the day page says so.
 */
export function TableDawn({
  game,
  news: { unread, dismiss },
  held = false,
}: {
  game: GameView;
  news: ReturnType<typeof useDawnNews>;
  held?: boolean;
}) {
  const announcement = game.dawnAnnouncement;
  // A tutorial over this dialog would be hidden from a screen reader.
  useTutorialBlocker('dawn-dialog', unread);
  return (
    <Dialog
      open={!held && unread}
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
                <CrossedPicture
                  player={{
                    id: player?.id ?? name,
                    avatar: player?.avatar,
                    backdrop: player?.backdrop,
                  }}
                />
                <h2>{name}</h2>
              </div>
            );
          })}
        </div>
        <p>Died during the night.</p>
        {announcement?.comets?.map((found) => (
          <CometLine found={found} key={found.player} />
        ))}
        <button className="primary full" onClick={dismiss}>
          Continue to the town
        </button>
      </DialogContent>
    </Dialog>
  );
}
