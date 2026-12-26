'use client';
import { NightRite } from '@/components/rite/night-rite';
import { TabsContent } from '@/components/ui/tabs';
import { type TableContext } from './display.tsx';
import { PlayerLobby } from './lobby.tsx';
import { HostLobby } from './host-lobby.tsx';
import { PuzzleRoomRow } from './puzzle-room-row.tsx';
import { PlayerNight, type Tonight } from './night.tsx';
import { StorytellerNight } from './night-tasks.tsx';
import { PlayerGame } from './day.tsx';
import { DayBallots } from './ballots.tsx';
import { StorytellerDay } from './teller-day.tsx';
import { CodeChip, TableFacts } from './banner.tsx';
import { StorytellerEnding, type OpenEnding } from '@/components/session-recap';
export function TableFlow({
  game,
  refresh,
  core,
  setActiveTab,
  pendingDeath,
  first,
  name,
  button,
  flash,
  openSetupStep,
  tonight,
  serverTime,
  submit,
  controlPending,
  socket,
  open,
  compact,
  nightWindowActive,
  clock,
  actionPending,
  error,
  timer,
  setChatPlayer,
  ending,
}: Pick<
  TableContext,
  | 'game'
  | 'refresh'
  | 'core'
  | 'setActiveTab'
  | 'pendingDeath'
  | 'first'
  | 'name'
  | 'button'
  | 'flash'
  | 'openSetupStep'
  | 'submit'
  | 'controlPending'
  | 'socket'
  | 'open'
  | 'compact'
  | 'nightWindowActive'
  | 'clock'
  | 'actionPending'
  | 'error'
  | 'timer'
  | 'setChatPlayer'
> & {
  tonight: Tonight;
  /** The server's time now. */
  serverTime: number;
  /** The finished game, while its Storyteller has its ending on this tab. */
  ending: OpenEnding | null;
}) {
  const rite = <NightRite key={`${game.code}:${game.me}:play`} game={game} />;
  // With the Night Rite off the Storyteller's game shows only the Puzzle Room.
  const riteOff =
    game.host &&
    !(game.rite?.host && (game.rite.enabled || game.rite.squads.length));
  if (ending) {
    const correct = game.controls.find((c) => c.action === 'end');
    return (
      <TabsContent value="flow">
        <StorytellerEnding
          {...{ game, ending, refresh }}
          onReturn={() => setActiveTab('flow')}
          onRecap={() => setActiveTab('recap')}
          onCorrect={correct && (() => open(correct))}
          meta={
            <>
              <CodeChip code={game.code} />
              <TableFacts game={game} />
            </>
          }
        >
          {game.phase === 'ended' && (
            <>
              <DayBallots game={game} name={name} refresh={refresh} />
              {rite}
              {riteOff && <PuzzleRoomRow />}
            </>
          )}
        </StorytellerEnding>
      </TabsContent>
    );
  }
  // A player's lobby leads with the table; their Night Rite vigil follows.
  if (!game.host && game.phase === 'lobby')
    return (
      <TabsContent value="flow">
        <PlayerLobby
          game={game}
          refresh={refresh}
          openRules={() => setActiveTab('script')}
          openLook={() => setActiveTab('cosmetic')}
          actions={core}
          button={button}
        />
        {rite}
      </TabsContent>
    );
  // The Storyteller's lobby leads with the players and their seats.
  if (game.host && game.phase === 'lobby')
    return (
      <TabsContent value="flow">
        <HostLobby
          {...{
            game,
            refresh,
            core,
            button,
            flash,
            submit,
            controlPending,
            socket,
            openSetupStep,
          }}
        />
      </TabsContent>
    );
  // A player's night: the Tonight card, their vigil and their character.
  if (!game.host && game.phase === 'night')
    return (
      <TabsContent value="flow">
        <PlayerNight
          game={game}
          tonight={tonight}
          now={serverTime}
          refresh={refresh}
          flash={flash}
          hints={game.hints.map((h) => (
            <p className="error" key={h}>
              {h}
            </p>
          ))}
          actions={
            core.length > 0 && (
              <div className="actions" data-tutorial="flow-actions">
                {core.map((c, i) => button(c, i === 0 && !c.danger))}
              </div>
            )
          }
        />
      </TabsContent>
    );
  if (!game.host)
    return (
      <PlayerGame
        {...{
          game,
          core,
          name,
          button,
          flash,
          submit,
          controlPending,
          rite,
          setActiveTab,
          socket,
        }}
      />
    );
  if (game.phase === 'night')
    return (
      <StorytellerNight
        game={game}
        core={core}
        pendingDeath={pendingDeath}
        first={first}
        button={button}
        flash={flash}
        name={name}
        compact={compact}
        nightWindowActive={nightWindowActive}
        clock={clock}
        {...{ open, submit, controlPending, actionPending, socket, error }}
        rite={
          <>
            {rite}
            {riteOff && <PuzzleRoomRow />}
          </>
        }
      />
    );
  return (
    <StorytellerDay
      {...{
        game,
        refresh,
        core,
        name,
        submit,
        controlPending,
        socket,
        open,
        clock,
        timer,
        compact,
        setActiveTab,
        setChatPlayer,
      }}
      rite={
        <>
          {rite}
          {riteOff && <PuzzleRoomRow />}
        </>
      }
    />
  );
}
