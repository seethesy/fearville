'use client';
import { NightRite } from '@/components/rite/night-rite';
import { TabsContent } from '@/components/ui/tabs';
import { type TableContext } from './display.tsx';
import { PlayerLobby } from './lobby.tsx';
import { HostLobby } from './host-lobby.tsx';
import { NextActionCard } from './day-card.tsx';
import { dayNextAction } from './next-action.ts';
import { PuzzleRoomRow } from './puzzle-room-row.tsx';
import { PlayerNight, type Tonight } from './night.tsx';
import { StorytellerNight } from './night-tasks.tsx';
import { PlayerGame } from './day.tsx';
import { DayBallots } from './ballots.tsx';
import { doomedPlayer } from './doomed.ts';
import { NomineePicture } from './nominee-picture.tsx';
import { StorytellerBallot } from './vote.tsx';
import { readingOut, useVoteResult, VoteResult } from './vote-result.tsx';
export function TableFlow({
  game,
  refresh,
  core,
  setActiveTab,
  pendingDeath,
  first,
  name,
  button,
  setRevealed,
  revealed,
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
  | 'setRevealed'
  | 'revealed'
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
> & {
  tonight: Tonight;
  /** The server's time now. */
  serverTime: number;
}) {
  const result = useVoteResult(game);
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
          revealed={revealed}
          setRevealed={setRevealed}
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
          setRevealed,
          revealed,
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
  const voting = !!game.active && game.phase === 'voting';
  // A vote that has just closed keeps its panel while its count plays; the
  // step that acts on it waits for the verdict.
  const shown = result?.ballot ?? game.active;
  // By day the next action leads the page in its own card, as the page's one
  // primary button; the phase's other controls follow here as secondary. The
  // vote grid sets any player's vote, so the Storyteller's own vote dialog is
  // not offered beside it.
  const day = dayNextAction(game.phase, core);
  const actions = (day ? day.rest : core).filter((c) => c.action !== 'vote');
  const page = (
    <>
      <div className="workspace-grid flow-dashboard">
        <section
          className={'panel flow-panel' + (flash ? ' rite-flash' : '')}
          data-tutorial="flow-panel"
        >
          <div className="nominee-heading">
            {shown && (
              <NomineePicture
                game={game}
                id={shown.target}
                doomed={doomedPlayer(game, readingOut(result))}
              />
            )}
            <div>
              <h2>
                {shown
                  ? name(shown.target) + ' is nominated'
                  : game.phase === 'discovery'
                    ? 'Find a quiet conversation.'
                    : game.phase === 'discussion'
                      ? 'Let the town talk.'
                      : game.phase === 'nomination'
                        ? 'Who will you nominate?'
                        : game.phase === 'dayReview'
                          ? 'The day’s decision.'
                          : 'Thank you for playing.'}
              </h2>
              <p className="muted">
                {voting || result
                  ? `Nominated by ${name(shown!.by)}.`
                  : game.active
                    ? `Nominated by ${name(game.active.by)}. ${game.active.threshold} yes votes needed to qualify for execution.`
                    : game.phase === 'discovery'
                      ? 'Speak with other players and compare what you know.'
                      : game.phase === 'discussion'
                        ? 'Share information and suspicions with the whole group.'
                        : game.phase === 'nomination'
                          ? 'Each living player may nominate once today.'
                          : game.phase === 'dayReview'
                            ? 'The Storyteller confirms the execution and any character effects before the next night.'
                            : ''}
              </p>
            </div>
          </div>
          {game.active && game.phase === 'defense' && (
            <div className="ballot-callout ballot-status">
              <p>Defense is in progress.</p>
            </div>
          )}
          {voting && <StorytellerBallot game={game} refresh={refresh} />}
          {result ? (
            <VoteResult hold={result} name={name} me={game.me} />
          ) : (
            <DayBallots game={game} name={name} refresh={refresh} />
          )}
          {game.hints.map((h) => (
            <p className="error" key={h}>
              {h}
            </p>
          ))}
          {!result && (
            <div className="actions" data-tutorial="flow-actions">
              {actions.map((c, i) => button(c, !day && i === 0))}
            </div>
          )}
        </section>
      </div>
      {rite}
      {riteOff && <PuzzleRoomRow />}
    </>
  );
  return (
    <TabsContent value="flow">
      {day ? (
        <div className="day-board">
          <NextActionCard
            next={
              result && !result.landed
                ? { ...day.next, reason: 'The vote is still being counted.' }
                : day.next
            }
            {...{ open, socket, controlPending }}
          />
          <div className="day-board-main">{page}</div>
        </div>
      ) : (
        page
      )}
    </TabsContent>
  );
}
