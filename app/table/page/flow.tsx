'use client';
import { NightRite } from '@/components/rite/night-rite';
import { TabsContent } from '@/components/ui/tabs';
import { type TableContext } from './display.tsx';
import { PlayerLobby } from './lobby.tsx';
import { HostLobby } from './host-lobby.tsx';
import { DAY_PHASES } from './next-action.ts';
import { PuzzleRoomRow } from './puzzle-room-row.tsx';
import { PlayerNight, type Tonight } from './night.tsx';
import { StorytellerNight } from './night-tasks.tsx';
import { PlayerGame } from './day.tsx';
import { DayBallots } from './ballots.tsx';
import { StorytellerDay } from './teller-day.tsx';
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
  predictions,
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
  | 'predictions'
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
}) {
  const rite = <NightRite key={`${game.code}:${game.me}:play`} game={game} />;
  // With the Night Rite off the Storyteller's game shows only the Puzzle Room.
  const riteOff =
    game.host &&
    !(game.rite?.host && (game.rite.enabled || game.rite.squads.length));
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
          refresh,
          core,
          name,
          button,
          flash,
          predictions,
          submit,
          controlPending,
          rite,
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
  if (DAY_PHASES.includes(game.phase))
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
  // The game is over.
  return (
    <TabsContent value="flow">
      <div className="workspace-grid flow-dashboard">
        <section
          className={'panel flow-panel' + (flash ? ' rite-flash' : '')}
          data-tutorial="flow-panel"
        >
          <h2>Thank you for playing.</h2>
          <DayBallots game={game} name={name} refresh={refresh} />
          {game.hints.map((h) => (
            <p className="error" key={h}>
              {h}
            </p>
          ))}
          <div className="actions" data-tutorial="flow-actions">
            {core.map((c, i) => button(c, i === 0))}
          </div>
        </section>
      </div>
      {rite}
      {riteOff && <PuzzleRoomRow />}
    </TabsContent>
  );
}
