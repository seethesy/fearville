'use client';
import { useId, type ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { RoleAbility, RoleName } from '@/components/role-text';
import { RoleTipsPanel } from '@/components/role-tips';
import { PlayerAvatar } from '@/components/player-avatar';
import { TabsContent } from '@/components/ui/tabs';
import type { Control } from '@/lib/game/types';
import { type TableContext } from './display.tsx';
import { DayBallots } from './ballots.tsx';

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
 * A player's Game tab once the game has started. By day and at the end one
 * focus card holds the current task and its main action, the character row
 * follows, then the Night Rite vigil. At night the Night Rite leads.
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
  rite,
}: PlayerGameProps) {
  const character = (
    <CharacterPanel game={game} revealed={revealed} setRevealed={setRevealed} />
  );
  if (game.phase === 'night')
    return (
      <TabsContent value="flow">
        {rite}
        <div className="workspace-grid flow-dashboard">
          {core.length > 0 && (
            <section
              className={'panel flow-panel' + (flash ? ' rite-flash' : '')}
              data-tutorial="flow-panel"
            >
              <div className="actions" data-tutorial="flow-actions">
                {core.map((c, i) => button(c, i === 0))}
              </div>
            </section>
          )}
          {character}
        </div>
      </TabsContent>
    );
  return (
    <TabsContent value="flow">
      <div className="workspace-grid flow-dashboard">
        <DayFocus
          {...{ game, refresh, core, name, button, flash, predictions }}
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
}: Pick<
  PlayerGameProps,
  'game' | 'refresh' | 'core' | 'name' | 'button' | 'flash' | 'predictions'
>) {
  const active = game.active;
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
  const [title, detail] = TASKS[game.phase] ?? ['', ''];
  const buttons: ReactNode[] = [
    ...(main ? [button(main, true)] : []),
    ...(chat ? [button(chat)] : []),
    ...others.map((c) => button(c)),
  ];
  return (
    <section
      className={'panel flow-panel day-focus' + (flash ? ' rite-flash' : '')}
      data-tutorial="flow-panel"
    >
      {active ? (
        <NomineeHeading game={game} name={name} />
      ) : (
        <>
          <h2>{title}</h2>
          {detail && <p className="muted">{detail}</p>}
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
        <LiveVotes game={game} name={name} vote={vote} button={button} />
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
}: Pick<PlayerGameProps, 'game' | 'name'>) {
  const active = game.active!;
  const nominee = game.players.find((p) => p.id === active.target);
  return (
    <div className="nominee-heading">
      {nominee && (
        <PlayerAvatar
          avatar={nominee.avatar}
          id={nominee.id}
          dead={!nominee.alive}
        />
      )}
      <div>
        <h2>
          {game.phase === 'voting'
            ? `Execute ${name(active.target)}?`
            : `${name(active.target)} is nominated`}
        </h2>
        <p className="nominee-line">
          Nominated by {name(active.by)} · {active.threshold}{' '}
          {active.threshold === 1 ? 'vote' : 'votes'} to execute
        </p>
      </div>
    </div>
  );
}

/** Each eligible player's answer, with this player's vote beside its status. */
function LiveVotes({
  game,
  name,
  vote,
  button,
}: Pick<PlayerGameProps, 'game' | 'name' | 'button'> & {
  vote: Control | undefined;
}) {
  const active = game.active!;
  return (
    <>
      <div className="ballot-callout ballot-status">
        <p>
          {!active.eligible.includes(game.me)
            ? 'You do not vote on this nomination.'
            : !active.myVoteSubmitted
              ? 'Your vote has not been submitted.'
              : active.myVote === null
                ? 'Your vote: ABSTAIN'
                : active.myVote
                  ? 'Your vote: YES'
                  : 'Your vote: NO'}
        </p>
        {vote &&
          (active.myVoteSubmitted
            ? button({ ...vote, title: 'Change your vote' })
            : button(vote, true))}
      </div>
      <section className="public-votes" aria-label="Live votes">
        <h3>
          Live votes ·{' '}
          {
            active.eligible.filter((id) => Object.hasOwn(active.votes, id))
              .length
          }
          /{active.eligible.length} answered
        </h3>
        {game.players.map((p) => (
          <div className="membership-row" key={p.id}>
            <span>{name(p.id)}</span>
            <strong>
              {p.id === active.target
                ? 'Nominee'
                : !active.eligible.includes(p.id)
                  ? 'Not voting'
                  : active.votes[p.id] === true
                    ? 'Yes'
                    : active.votes[p.id] === false
                      ? 'No'
                      : active.votes[p.id] === null
                        ? 'Abstained'
                        : 'Waiting'}
            </strong>
          </div>
        ))}
      </section>
    </>
  );
}

/**
 * The player's character, hidden until they reveal it, with their role tips
 * inline under it while the Show tips setting is on.
 */
function CharacterPanel({
  game,
  revealed,
  setRevealed,
}: Pick<PlayerGameProps, 'game' | 'revealed' | 'setRevealed'>) {
  const id = useId();
  if (!game.character) return null;
  const character = game.character;
  return (
    <section className="panel character-panel" aria-label="Your character">
      <button
        type="button"
        className="secondary character-peek"
        data-tutorial="character-reveal"
        aria-expanded={revealed}
        aria-controls={id}
        onClick={() => setRevealed(!revealed)}
      >
        {revealed ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        {revealed ? 'Hide character' : 'Reveal my character'}
      </button>
      <div id={id} className="character-reveal" hidden={!revealed}>
        {revealed && (
          <>
            <h2>
              <RoleName id={character.id ?? ''} fallback={character.name} />
            </h2>
            <p className="alignment">{character.alignment} team</p>
            <p>
              <RoleAbility id={character.id} fallback={character.description} />
            </p>
          </>
        )}
      </div>
      <RoleTipsPanel
        tips={game.character.tips}
        script={game.script}
        roleId={game.character.id}
      />
    </section>
  );
}
