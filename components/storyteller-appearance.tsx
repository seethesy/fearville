'use client';
import { useState } from 'react';
import { AvatarPicker } from '@/components/avatar-picker';
import { StorytellerFace } from '@/components/storyteller-face';
import { Sheet } from '@/components/ui/sheet';
import type { GameView } from '@/lib/game/view';

/** The Storyteller's own row in the lobby, with the way to their picture. */
export function StorytellerAppearance({
  game,
  refresh,
}: {
  game: GameView;
  refresh: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="storyteller-own">
      <StorytellerFace name={game.hostName} avatar={game.hostAvatar} />
      <button type="button" className="secondary" onClick={() => setOpen(true)}>
        Change picture
      </button>
      <Sheet open={open} onOpenChange={setOpen} title="Your picture">
        <AvatarPicker
          game={game}
          refresh={refresh}
          onSaved={() => setOpen(false)}
        />
      </Sheet>
    </div>
  );
}
