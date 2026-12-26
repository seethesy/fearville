'use client';
import type { ReactNode } from 'react';
import { TabsContent } from '@/components/ui/tabs';
import type { GameView } from '@/lib/game/view';
import { type TableContext } from './display.tsx';
import { NextActionCard } from './day-card.tsx';
import { DayNeeds } from './day-needs.tsx';
import { dayNextAction } from './next-action.ts';
import { DayBallots } from './ballots.tsx';
import { doomedPlayer } from './doomed.ts';
import { NomineePicture } from './nominee-picture.tsx';
import { Town } from './town.tsx';
import { StorytellerBallot } from './vote.tsx';
import { readingOut, useVoteResult, VoteResult } from './vote-result.tsx';

/** What each day phase offers in its own card, beside the step forward. */
const CARD_ACTIONS = ['nominate', 'resolveDeath', 'advance', 'finishDay'];

/**
 * The Storyteller's day: one card with the next step, the clock and what the
 * phase offers; what needs them now; the day's votes; and the whole town. On
 * a phone they follow each other, on a computer they stand in columns. When
 * the rules say a side has won, that comes first, in the gold frame.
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
  | 'setActiveTab'
  | 'setChatPlayer'
> & { rite: ReactNode }) {
  const result = useVoteResult(game);
  const day = dayNextAction(game.phase, core);
  if (!day) return null;
  const voting = !!game.active && game.phase === 'voting';
  // A vote that has just closed keeps its panel while its count plays; the
  // step that acts on it waits for the verdict.
  const shown = result?.ballot ?? game.active;
  const own = day.rest.filter((c) => CARD_ACTIONS.includes(c.action));
  // The vote grid sets any player's vote, so the Storyteller's own vote
  // dialog is not offered beside it.
  const others = day.rest.filter(
    (c) => !CARD_ACTIONS.includes(c.action) && c.action !== 'vote',
  );
  const won = game.rulesWinner ?? null;
  return (
    <TabsContent value="flow">
      <div className="teller-day">
        <div className="teller-column">
          {won && <WinnersPrompt won={won} {...{ game, open }} />}
          <NextActionCard
            quiet={!!won}
            next={
              result && !result.landed
                ? { ...day.next, reason: 'The vote is still being counted.' }
                : day.next
            }
            actions={own}
            {...{
              game,
              open,
              socket,
              submit,
              controlPending,
              clock,
              timer,
            }}
          />
        </div>
        <div className="teller-column">
          <DayNeeds
            controls={others}
            hints={won ? game.hints.slice(1) : game.hints}
            {...{ game, open, setChatPlayer, setActiveTab }}
          />
          {(shown || game.ballots.length > 0) && (
            <section className="panel day-votes">
              {shown && (
                <div className="nominee-heading">
                  <NomineePicture
                    game={game}
                    id={shown.target}
                    doomed={doomedPlayer(game, readingOut(result))}
                  />
                  <div>
                    <h2>{name(shown.target)} is nominated</h2>
                    <p className="muted">Nominated by {name(shown.by)}.</p>
                  </div>
                </div>
              )}
              {voting && <StorytellerBallot game={game} refresh={refresh} />}
              {result ? (
                <VoteResult hold={result} name={name} me={game.me} />
              ) : (
                <DayBallots game={game} name={name} refresh={refresh} />
              )}
            </section>
          )}
        </div>
        <div className="teller-column">
          <Town game={game} open={open} />
        </div>
      </div>
      {rite}
    </TabsContent>
  );
}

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
      <h2>{won === 'Good' ? 'The Horror is dead' : 'Two players are left'}</h2>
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
