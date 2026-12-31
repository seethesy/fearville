'use client';
import { useState, type ReactNode } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { GameView } from '@/lib/game/view';
import type { TextTransport } from '@/lib/game/online/text';
import { VillageSquare } from './village-square.tsx';
import { VoiceBar } from './voice-bar.tsx';

/**
 * The Messages tab of an Online Play table: the Village Square the whole
 * table shares, beside the private conversations every table has.
 * `children` renders those, told whether they are on screen.
 */
export function OnlineMessages({
  game,
  session,
  connected,
  active,
  text,
  children,
}: {
  game: GameView;
  /** The open connection's id. */
  session?: string;
  connected: boolean;
  /** The Messages tab is on screen. */
  active: boolean;
  /** Says and hears conversation text over the table's connection. */
  text: TextTransport;
  children: (active: boolean) => ReactNode;
}) {
  const [tab, setTab] = useState<'square' | 'private'>('square');
  return (
    <Tabs
      value={tab}
      onValueChange={(value) =>
        setTab(value === 'private' ? 'private' : 'square')
      }
      className="notes-tabs online-tabs"
    >
      <TabsList
        aria-label="Conversations"
        className="notes-tab-list online-tab-list"
      >
        <TabsTrigger value="square">Village Square</TabsTrigger>
        <TabsTrigger value="private">
          {game.host
            ? 'Players'
            : game.storyteller
              ? game.hostName
              : 'Storyteller'}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="square" keepMounted>
        <VillageSquare
          game={game}
          session={session}
          connected={connected}
          active={active && tab === 'square'}
          text={text}
        />
      </TabsContent>
      <TabsContent value="private" keepMounted>
        <VoiceBar game={game} session={session} />
        {children(active && tab === 'private')}
      </TabsContent>
    </Tabs>
  );
}
