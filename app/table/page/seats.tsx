'use client';
import { PlayerNotes } from '@/components/player-notes';
import { TabsContent } from '@/components/ui/tabs';
import { type TableContext } from './display.tsx';
import { StorytellerSeats } from './play-seats.tsx';
// The Seats tab once the game starts (the Storyteller's lobby runs the
// Setup tab instead: ./setup-tab.tsx), and a player's Notes.
export function TableSeats({
  game,
  open,
  actionPending,
  socket,
  compact,
  setChatPlayer,
  setActiveTab,
}: Pick<
  TableContext,
  | 'game'
  | 'open'
  | 'actionPending'
  | 'socket'
  | 'compact'
  | 'setChatPlayer'
  | 'setActiveTab'
>) {
  return (
    <TabsContent value="seats" keepMounted>
      {!game.host && game.phase !== 'lobby' && (
        <div data-tutorial="notes-panel">
          <PlayerNotes
            key={'notes:' + game.code + game.me + game.gameStartedAt}
            game={game}
          />
        </div>
      )}
      {game.host && game.phase !== 'lobby' && (
        <StorytellerSeats
          {...{
            game,
            open,
            actionPending,
            socket,
            compact,
            setChatPlayer,
            setActiveTab,
          }}
        />
      )}
    </TabsContent>
  );
}
