'use client';
import type { ReactNode } from 'react';
import { TabsContent } from '@/components/ui/tabs';
import type { GameView } from '@/lib/game/view';
import { type TableContext } from './display.tsx';
import { NextActionCard } from './day-card.tsx';
import { DayNeeds } from './day-needs.tsx';
import { dayNextAction, type NextAction } from './next-action.ts';
import { doomedPlayer } from './doomed.ts';
import { ballotTally, countSoFar } from './tally.ts';
import { DayNominations, WithdrawNomination } from './teller-nominations.tsx';
import { TellerResult, useTellerResult } from './teller-result.tsx';
import { reviewOnStage, TellerReview } from './teller-review.tsx';
import { TellerStage } from './teller-stage.tsx';
import { TellerVote } from './teller-vote.tsx';
import { TellerTown } from './teller-town.tsx';
import { readingOut } from './vote-result.tsx';

/** What each day phase offers in its own card, beside the step forward. */
const CARD_ACTIONS = ['nominate', 'resolveDeath', 'advance', 'finishDay'];
/** What the vote page and the end of the day offer in their own way. */
const PAGE_ACTIONS = [
  'vote',
  'fillVotes',
  'withdrawNomination',
  'execute',
  'noExecution',
];

/**
 * The Storyteller's day: one card with the next step, the clock and what the
 * phase offers; what needs them now; the day's votes; and the whole town. On
 * a phone they follow each other, the open vote before the card, whose step
 * then stands above the tab bar. On a computer they stand in columns, with
 * the nominee on the scaffold between them. When the rules say a side has
 * won, that comes first, in the gold frame.
 */
export function StorytellerDay({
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
  rite,
}: Pick<
  TableContext,
  | 'game'
  | 'refresh'
  | 'core'
  | 'name'
  | 'submit'
  | 'controlPending'
  | 'socket'
  | 'open'
  | 'clock'
  | 'timer'
  | 'compact'
  | 'setActiveTab'
  | 'setChatPlayer'
> & { rite: ReactNode }) {
  const result = useTellerResult(game);
  const day = dayNextAction(game.phase, core);
  if (!day) return null;
  const own = day.rest.filter((c) => CARD_ACTIONS.includes(c.action));
  const others = day.rest.filter(
    (c) => ![...CARD_ACTIONS, ...PAGE_ACTIONS].includes(c.action),
  );
  const withdraw = day.rest.find((c) => c.action === 'withdrawNomination');
  const won = game.rulesWinner ?? null;
  const voting = !!game.active && game.phase === 'voting';
  const waiting = day.rest.some((c) => c.action === 'fillVotes');
  // The day's ruling is the step, until it is made.
  const ruling = !result && day.next.control?.action === 'noExecution';
  const card = (
    <div className="teller-column teller-left" key="left">
      {won && <WinnersPrompt won={won} {...{ game, open }} />}
      {ruling ? (
        <TellerReview
          quiet={!!won}
          {...{ game, name, open, socket, submit, controlPending }}
        />
      ) : (
        <NextActionCard
          quiet={!!won || (voting && waiting && !timer?.up)}
          bar={(voting || !!result) && compact}
          next={result ? afterResult(game, result, day.next) : day.next}
          actions={result ? [] : own}
          {...{ game, open, socket, submit, controlPending, clock, timer }}
        >
          {withdraw && (
            <WithdrawNomination
              control={withdraw}
              {...{ submit, controlPending, socket }}
            />
          )}
        </NextActionCard>
      )}
      <DayNeeds
        controls={others}
        hints={won ? game.hints.slice(1) : game.hints}
        {...{ game, open, setChatPlayer, setActiveTab }}
        {...{ submit, controlPending, socket, refresh }}
      />
    </div>
  );
  const votes = (
    <div className="teller-column teller-middle" key="middle">
      {voting && (
        <TellerVote {...{ game, name, refresh, submit, controlPending }} />
      )}
      {result && <TellerResult hold={result.hold} {...{ game, name }} />}
      {(!result || result.hold.landed) && (
        <DayNominations {...{ game, name, refresh }} />
      )}
    </div>
  );
  return (
    <TabsContent value="flow">
      <div className="teller-day">
        <Stage game={game} name={name} result={result} />
        {voting || result ? [votes, card] : [card, votes]}
        <div className="teller-column teller-right">
          <TellerTown game={game} open={open} />
        </div>
      </div>
      {rite}
    </TabsContent>
  );
}

/** Who stands on the scaffold now: the nominee, whoever was just voted on, or
 * at the end of the day whom it is about. Nobody while nominations are open. */
function Stage({
  game,
  name,
  result,
}: Pick<TableContext, 'game' | 'name'> & {
  result: ReturnType<typeof useTellerResult>;
}) {
  const ballot = result?.hold.ballot ?? game.active;
  if (!ballot) {
    const review = reviewOnStage(game);
    return (
      review && (
        <TellerStage
          doomed={doomedPlayer(game)}
          {...{ game, name }}
          {...review}
        />
      )
    );
  }
  const open = game.active;
  const yes = result
    ? countSoFar(ballot.votes, result.hold.voters, result.hold.shown).yes
    : open
      ? ballotTally(open).yes
      : 0;
  return (
    <TellerStage
      game={game}
      name={name}
      id={ballot.target}
      by={ballot.by}
      doomed={doomedPlayer(game, readingOut(result?.hold ?? null))}
      votes={
        game.phase === 'defense' ? undefined : { yes, needed: ballot.threshold }
      }
    />
  );
}

/** After a vote the card leads back to what follows it, once it is read. */
function afterResult(
  game: GameView,
  { hold, dismiss }: NonNullable<ReturnType<typeof useTellerResult>>,
  next: NextAction,
): NextAction {
  const label =
    game.phase === 'dayReview' ? 'End of the day' : 'Back to nominations';
  return hold.landed
    ? { label, press: dismiss }
    : { ...next, label, reason: 'The vote is still being counted.' };
}

const OVER: Record<NonNullable<GameView['rulesWinner']>, string> = {
  Good: 'The Horror is dead',
  Evil: 'Two players are left',
  Jester: 'The Jester was executed',
};
/**
 * The rules say a side has won. It is the Storyteller's to announce, now or
 * later: the day goes on below it. No player is told.
 */
function WinnersPrompt({
  won,
  game,
  open,
}: { won: NonNullable<GameView['rulesWinner']> } & Pick<
  TableContext,
  'game' | 'open'
>) {
  const end = game.controls.find((c) => c.action === 'end');
  return (
    <section className="panel frame-gold winners-prompt">
      <h2>{OVER[won]}</h2>
      <button
        type="button"
        className="primary full"
        disabled={!end}
        onClick={() => end && open(end)}
      >
        Announce winners
      </button>
    </section>
  );
}
