'use client';
import { useRef, type ReactNode } from 'react';
import { Eye } from 'lucide-react';
import { RoleRevealCard } from '@/components/role-reveal-card';
import { RoleTipsPanel } from '@/components/role-tips';
import { TabsContent } from '@/components/ui/tabs';
import { type TableContext } from './display.tsx';
import { DayBallots } from './ballots.tsx';
import { doomedPlayer } from './doomed.ts';
import { NomineePicture } from './nominee-picture.tsx';
import { PlayerVote } from './vote.tsx';
import { readingOut, useVoteResult, VoteResult } from './vote-result.tsx';
import { votesToExecute } from './tally.ts';
import { AiTablePause } from '@/components/ai-table-pause';

type PlayerGameProps = Pick<
  TableContext,
  | 'game'
  | 'refresh'
  | 'core'
  | 'name'
  | 'button'
  | 'setRevealed'
  | 'revealed'
  | 'flash'
  | 'predictions'
  | 'submit'
  | 'controlPending'
> & { rite: ReactNode };

/** The task a player's focus card names for each phase without a nominee. */
const TASKS: Record<string, [title: string, detail: string]> = {
  discovery: [
    'Find a quiet conversation.',
    'Speak with other players and compare what you know.',
  ],
  discussion: [
    'Let the town talk.',
    'Share information and suspicions with the whole group.',
  ],
  nomination: [
    'Who will you nominate?',
    'Each living player may nominate once today.',
  ],
  dayReview: [
    'The day’s decision.',
    'The Storyteller confirms the execution and any character effects before the next night.',
  ],
  ended: ['Thank you for playing.', ''],
};

/** Controls that are the phase's own next step for a player. */
const PHASE_ACTIONS = ['nominate', 'returnLobby'];

/**
 * A player's Game tab by day and at the end of the game (the night has its
 * own screen, `night.tsx`): one focus card holds the current task and its
 * main action, the character row follows, then the Night Rite vigil.
 */
export function PlayerGame({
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
}: PlayerGameProps) {
  const character = (
    <CharacterPanel game={game} revealed={revealed} setRevealed={setRevealed} />
  );
  return (
    <TabsContent value="flow">
      <div className="workspace-grid flow-dashboard">
        <DayFocus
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
          }}
        />
        {character}
        {rite}
      </div>
    </TabsContent>
  );
}

/** The current task, its main action and the vote in progress. */
function DayFocus({
  game,
  refresh,
  core,
  name,
  button,
  flash,
  predictions,
  submit,
  controlPending,
}: Omit<PlayerGameProps, 'setRevealed' | 'revealed' | 'rite'>) {
  const result = useVoteResult(game);
  const active = game.active;
  const doomed = doomedPlayer(game, readingOut(result));
  const voting = !!active && game.phase === 'voting';
  const vote = voting ? core.find((c) => c.action === 'vote') : undefined;
  const main = core.find((c) => PHASE_ACTIONS.includes(c.action));
  const others = core.filter((c) => c !== main && c !== vote);
  // With no game action of its own, the phase's main action opens Messages.
  const chat =
    !main && !voting && game.phase !== 'ended'
      ? game.controls.find((c) => c.action === 'chat')
      : undefined;
  // This player's own nomination, shown as made until its ack.
  const nominating = predictions.find(
    (p) => p.action === 'nominate' && p.me === game.me,
  );
  const [title, detail] =
    game.phase === 'dayReview' && game.noExecution
      ? ['No one was executed.', '']
      : (TASKS[game.phase] ?? ['', '']);
  const buttons: ReactNode[] = [
    ...(main ? [button(main, true)] : []),
    ...(chat ? [button(chat)] : []),
    ...others.map((c) => button(c)),
  ];
  // A vote that has just closed keeps its panel while its count plays.
  if (result)
    return (
      <section
        className="panel frame-gold flow-panel day-focus"
        data-tutorial="flow-panel"
      >
        <NomineeHeading
          game={game}
          name={name}
          nomination={result.ballot}
          doomed={doomed}
          voting
        />
        <VoteResult hold={result} name={name} me={game.me} />
      </section>
    );
  return (
    <section
      className={
        'panel frame-gold flow-panel day-focus' + (flash ? ' rite-flash' : '')
      }
      data-tutorial="flow-panel"
    >
      {active ? (
        <NomineeHeading
          game={game}
          name={name}
          nomination={active}
          doomed={doomed}
          voting={voting}
        />
      ) : (
        <>
          <h2>{title}</h2>
          {detail && <p className="muted">{detail}</p>}
          <AiTablePause automatic={game.automatic} />
        </>
      )}
      {nominating?.action === 'nominate' && game.phase === 'nomination' && (
        <div className="ballot-callout ballot-status">
          <p>You nominated {name(nominating.target)}.</p>
        </div>
      )}
      {active && game.phase === 'defense' && (
        <p className="muted">
          Listen to their defense. Voting opens when it ends.
        </p>
      )}
      {voting && (
        <PlayerVote {...{ game, name, vote, submit, controlPending }} />
      )}
      {buttons.length > 0 && (
        <div className="actions" data-tutorial="flow-actions">
          {buttons}
        </div>
      )}
      <DayBallots game={game} name={name} refresh={refresh} />
    </section>
  );
}

/** The nominee's portrait and name, with who nominated them under it. */
function NomineeHeading({
  game,
  name,
  nomination: active,
  doomed,
  voting,
}: Pick<PlayerGameProps, 'game' | 'name'> & {
  nomination: { by: string; target: string; threshold: number };
  /** Who carries the Doomed plank. */
  doomed: string;
  voting: boolean;
}) {
  return (
    <div className="nominee-heading">
      <NomineePicture game={game} id={active.target} doomed={doomed} />
      <div>
        <h2>
          {voting
            ? `Execute ${name(active.target)}?`
            : `${name(active.target)} is nominated`}
        </h2>
        <p className="nominee-line">
          Nominated by {name(active.by)}
          {!voting && ` · ${votesToExecute(active.threshold)}`}
        </p>
      </div>
    </div>
  );
}

/**
 * The player's character, hidden until they reveal it as a card, with their role tips
 * inline under it while the Show tips setting is on.
 */
function CharacterPanel({
  game,
  revealed,
  setRevealed,
}: Pick<PlayerGameProps, 'game' | 'revealed' | 'setRevealed'>) {
  const peek = useRef<HTMLButtonElement>(null);
  if (!game.character) return null;
  const character = game.character;
  return (
    <section className="panel character-panel" aria-label="Your character">
      <button
        type="button"
        className="secondary character-peek"
        data-tutorial="character-reveal"
        ref={peek}
        aria-haspopup="dialog"
        aria-expanded={revealed}
        onClick={() => setRevealed(true)}
      >
        <Eye aria-hidden="true" />
        Reveal my character
      </button>
      <RoleRevealCard
        character={character}
        open={revealed}
        onClose={() => setRevealed(false)}
        trigger={peek}
      />
      <RoleTipsPanel
        tips={game.character.tips}
        script={game.script}
        roleId={game.character.id}
      />
    </section>
  );
}
