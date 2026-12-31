'use client';
import { type ReactNode } from 'react';
import { TabsContent } from '@/components/ui/tabs';
import { AiTablePause } from '@/components/ai-table-pause';
import { type TableContext } from './display.tsx';
import { BreakCurse, breaksCurse } from './break-curse.tsx';
import { DayDeeds, isDeed } from './day-deeds.tsx';
import { DayVotes } from './day-votes.tsx';
import { doomedPlayer } from './doomed.ts';
import {
  Nominations,
  noNominationText,
  useNomineeChoice,
} from './nominations.tsx';
import { PlayerVote, PlayerVoteResult } from './player-vote.tsx';
import { calledBy, Stage, StageLanterns } from './stage.tsx';
import { votesToExecute } from './tally.ts';
import { DawnRow, DeadRow, Town } from './town.tsx';
import { readingOut, useVoteResult } from './vote-result.tsx';

type PlayerGameProps = Pick<
  TableContext,
  | 'game'
  | 'core'
  | 'name'
  | 'button'
  | 'flash'
  | 'submit'
  | 'controlPending'
  | 'setActiveTab'
  | 'socket'
> & { rite: ReactNode };

/** The parts of the day in which players only talk. */
const TALKING = ['discovery', 'discussion'];

/**
 * A player's Game tab by day and at the end of the game (the night has its
 * own screen, `night.tsx`). While the town talks, the page is the town itself
 * and what this player can do now; from the nominations on it is the
 * execution stage. A PC has the town or the stage on the left and the
 * player's own actions beside it.
 */
export function PlayerGame({
  core,
  rite,
  name,
  button,
  flash,
  ...props
}: PlayerGameProps) {
  const { game, submit, controlPending, setActiveTab, socket } = props;
  const result = useVoteResult(game);
  const nomination = useNomineeChoice(game, name);
  const doomed = doomedPlayer(game, readingOut(result));
  const online = socket.connected;
  // A vote that has just closed keeps its page while its count plays.
  const phase = result ? 'voting' : game.phase;
  const talking = TALKING.includes(phase);
  const ended = phase === 'ended';
  const deeds = core.filter(isDeed);
  const taken = ['nominate', 'vote'];
  const curse = core.find(breaksCurse);
  const rest = core.filter(
    (c) => !isDeed(c) && c !== curse && !taken.includes(c.action),
  );
  const nominate = core.find((c) => c.action === 'nominate');
  const chat = game.controls.find((c) => c.action === 'chat');
  const town = <Town game={game} setActiveTab={setActiveTab} />;
  const main = () => {
    switch (phase) {
      case 'nomination':
        return (
          <>
            <DayVotes {...{ game, name, doomed }} />
            {nominate ? (
              <Nominations
                {...{ game, submit, controlPending, online }}
                control={nominate}
                choice={nomination.choice}
                choose={nomination.choose}
              />
            ) : (
              <>
                <p className="day-word">{noNominationText(game)}</p>
                {town}
              </>
            )}
          </>
        );
      case 'defense':
        return game.active ? (
          <>
            <Defense {...{ game, name, doomed }} beaten={nomination.beaten} />
            {town}
            <DayVotes {...{ game, name, doomed }} />
          </>
        ) : null;
      case 'voting':
        return (
          <>
            {(result?.ballot ?? game.active) && (
              <Stage
                game={game}
                nominee={(result?.ballot ?? game.active)!.target}
                doomed={doomed}
              />
            )}
            {result ? (
              <PlayerVoteResult {...{ game, name }} hold={result} />
            ) : (
              game.active && (
                <PlayerVote
                  {...{ game, name, submit, controlPending }}
                  vote={core.find((c) => c.action === 'vote')}
                />
              )
            )}
          </>
        );
      case 'dayReview':
        return (
          <>
            <DayEnd {...{ game, name, doomed }} />
            <DayVotes {...{ game, name, doomed }} standing={false} />
          </>
        );
      default:
        return talking ? town : null;
    }
  };
  return (
    <TabsContent value="flow">
      <div className="day-page" data-phase={phase}>
        <div
          className={'day-main' + (flash ? ' rite-flash' : '')}
          data-tutorial="flow-panel"
        >
          {talking && <DawnRow game={game} />}
          <AiTablePause automatic={game.automatic} />
          {main()}
          {ended && <p className="day-word">Thank you for playing.</p>}
        </div>
        <div className="day-side" data-tutorial="flow-actions">
          {curse && (
            <BreakCurse
              control={curse}
              {...{ submit, controlPending, online }}
            />
          )}
          {!ended && <DeadRow game={game} />}
          {rest.map((c) => button(c, true))}
          {!ended && (
            <DayDeeds
              {...{ game, submit, controlPending, deeds, online }}
              gold={talking && !curse}
            />
          )}
          {!talking && !ended && <DawnRow game={game} />}
          {!ended && chat && button(chat)}
          {rite}
        </div>
      </div>
    </TabsContent>
  );
}

/** Someone defends themselves on the stage; the vote comes after. */
function Defense({
  game,
  name,
  doomed,
  beaten,
}: Pick<TableContext, 'game' | 'name'> & {
  doomed: string;
  /** Said to a player whose own choice came too late. */
  beaten: string;
}) {
  const active = game.active!;
  const mine = active.target === game.me;
  return (
    <>
      <Stage game={game} nominee={active.target} doomed={doomed} />
      <StageLanterns yes={0} needed={active.threshold}>
        <strong>{votesToExecute(active.threshold)}</strong>
        <span>Nominated by {calledBy({ game, name }, active.by)}</span>
      </StageLanterns>
      <section className={'panel day-box' + (mine ? ' frame-gold' : '')}>
        <h2>{mine ? 'Your turn to speak' : 'The defense'}</h2>
        <p>
          {mine
            ? 'Defend yourself. Voting opens when your time ends.'
            : 'Listen to their defense. Voting opens when it ends.'}
        </p>
        {beaten && <p>{beaten}</p>}
      </section>
    </>
  );
}

/** What the day's votes decided, and what the Storyteller still settles. */
function DayEnd({
  game,
  name,
  doomed,
}: Pick<TableContext, 'game' | 'name'> & { doomed: string }) {
  const { leader, execution, noExecution } = game;
  const who = execution || (leader.tied || noExecution ? '' : leader.target);
  const mine = who === game.me;
  const title = execution
    ? `${mine ? 'You were' : `${name(execution)} was`} executed`
    : noExecution
      ? 'No one was executed'
      : who
        ? `${mine ? 'You are' : `${name(who)} is`} to be executed`
        : 'No one is to be executed';
  const ruled = !!execution || noExecution;
  return (
    <>
      {who && <Stage game={game} nominee={who} doomed={doomed} />}
      <section className="panel day-box">
        <h2>{title}</h2>
        {game.executionNews && (
          <p className="execution-news">{game.executionNews}</p>
        )}
        <p>
          {/* Why nobody is executed is only said while it is the count alone. */}
          {!ruled && leader.tied && 'The vote is tied. '}
          {!ruled && !leader.tied && !who && 'No one had enough votes. '}
          {ruled
            ? 'The Storyteller settles any character effects, then the night begins.'
            : 'The Storyteller confirms the day’s decision and any character effects before the night.'}
        </p>
      </section>
    </>
  );
}
