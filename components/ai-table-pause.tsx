import type { GameView } from '@/lib/game/view';

/**
 * The one line a seat reads while a game the AI Storyteller runs has
 * stopped. It says nothing of why. Only the organizer's line mentions what
 * they can do about it, and their buttons follow with the other actions.
 */
export function AiTablePause({
  automatic,
  night = false,
}: {
  automatic: GameView['automatic'];
  night?: boolean;
}) {
  if (!automatic?.waiting) return null;
  const what = night ? 'The night' : 'The game';
  return (
    <output className="muted">
      {automatic.exit
        ? `${what} has stopped and cannot go on by itself. You can cancel this round${automatic.retry ? ' or ask the AI Storyteller to try again' : ''}.`
        : automatic.retry
          ? `${what} has stopped. You can ask the AI Storyteller to try again.`
          : `${what} has paused. You do not need to do anything.`}
    </output>
  );
}
