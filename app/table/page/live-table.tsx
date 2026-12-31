'use client';
import type { ReactNode } from 'react';
import { HouseRequests } from '@/components/online/house-requests';
import { VoiceBar } from '@/components/online/voice-bar';
import { TableOnline } from '@/hooks/use-table-actions';
import type { useTableSocket } from '@/hooks/use-table-socket';
import { VoiceProvider } from '@/hooks/use-voice';
import type { GameView } from '@/lib/game/view';

type Socket = ReturnType<typeof useTableSocket>;

/**
 * What the table's open connection gives everything on its page: whether it
 * is up, and voice, which goes on from tab to tab.
 */
export function LiveTable({
  game,
  socket,
  children,
}: {
  game: GameView;
  socket: Socket;
  children: ReactNode;
}) {
  return (
    <TableOnline.Provider value={socket.connected}>
      <VoiceProvider
        game={game}
        session={socket.session}
        transport={socket.voice}
      >
        {children}
      </VoiceProvider>
    </TableOnline.Provider>
  );
}

/**
 * What an Online Play table shows over every tab: who asks to come into the
 * reader's house, and voice. The Messages tab has voice in the page itself.
 */
export function LiveNotices({
  game,
  socket,
  tab,
}: {
  game: GameView;
  socket: Socket;
  tab: string;
}) {
  const { session, connected } = socket;
  return (
    <>
      <HouseRequests game={game} session={session} connected={connected} />
      {tab !== 'messages' && <VoiceBar game={game} session={session} />}
    </>
  );
}
