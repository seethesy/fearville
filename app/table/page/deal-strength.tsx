'use client';
// Team strength in the setup picks dialog (the `saveSetup` and `start`
// controls). Roles come from the Storyteller's own view of the seats; curses
// come from the dialog's unsubmitted `curse_<id>` picks, so the bars move as
// they change.
import { TeamStrength } from '@/components/team-strength';
import { CURSE_PICKS } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import type { Values } from './fields.tsx';

export function DealStrength({
  game,
  values,
}: {
  game: GameView;
  values: Values;
}) {
  if (!game.host) return null;
  return (
    <TeamStrength
      script={game.script}
      players={game.players.length}
      roles={game.players.map((p) => p.role ?? '').filter(Boolean)}
      curses={CURSE_PICKS.filter((c) => values[c.key]).map((c) => c.curse.id)}
    />
  );
}
