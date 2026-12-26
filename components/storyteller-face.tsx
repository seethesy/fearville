'use client';
/* oxlint-disable next/no-img-element -- Local drawn art. */
/**
 * The Storyteller at a table: their framed picture with a small lantern on
 * it, their name and the word "Storyteller". The one way the app shows who
 * runs a table, so nobody takes them for a player. `StorytellerPicture` is
 * the picture alone, beside a heading that already names them.
 */
import { PlayerAvatar } from '@/components/player-avatar';

export function StorytellerPicture({ avatar }: { avatar: string }) {
  return (
    <span className="storyteller-picture">
      <PlayerAvatar avatar={avatar} id="host" />
      <span className="storyteller-lantern">
        <img src="/marks/lantern-lit.svg" alt="" draggable={false} />
      </span>
    </span>
  );
}

export function StorytellerFace({
  name,
  avatar,
}: {
  name: string;
  avatar: string;
}) {
  return (
    <span className="storyteller-face">
      <StorytellerPicture avatar={avatar} />
      <span className="storyteller-words">
        <strong>{name}</strong>
        {/* "AI Storyteller" already says it. */}
        {!/\bstoryteller\b/i.test(name) && <small>Storyteller</small>}
      </span>
    </span>
  );
}
