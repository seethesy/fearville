'use client';
import { RoleAbility, RoleName } from '@/components/role-text';
import { NightRite } from '@/components/rite/night-rite';
import { ShareInvite } from '@/components/share-invite';
import { StorytellerVote } from '@/components/storyteller-vote';
import { TableSeating } from '@/components/table-seating';
import { TabsContent } from '@/components/ui/tabs';
import { InviteFriends } from '@/components/social/invite-friends';
import { RoleTipsPanel } from '@/components/role-tips';
import { RolePresets } from '@/components/role-presets';
import { GlossaryText } from '@/components/glossary-text';
import { type TableContext } from './display.tsx';
import { PlayerLobby } from './lobby.tsx';
import { PlayerNight, type Tonight } from './night.tsx';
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
  tonight,
  serverTime,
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
> & {
  tonight: Tonight;
  /** The server's time now. */
  serverTime: number;
}) {
  // A player's vote control sits beside their vote status instead of
  // below the live vote list, so it stays on screen on phones.
  const voteControl =
    !game.host && game.phase === 'voting' && game.active
      ? core.find((c) => c.action === 'vote')
      : undefined;
  const actions = voteControl ? core.filter((c) => c !== voteControl) : core;
  // This player's own nomination, shown as made until its ack.
  const nominating = predictions.find(
    (p) => p.action === 'nominate' && p.me === game.me,
  );
  const rite = <NightRite key={`${game.code}:${game.me}:play`} game={game} />;
  // A player's lobby leads with the table; their Night Rite vigil follows.
  if (!game.host && game.phase === 'lobby')
    return (
      <TabsContent value="flow">
        <PlayerLobby
          game={game}
          refresh={refresh}
          openRules={() => setActiveTab('script')}
          actions={actions}
          button={button}
        />
        {rite}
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
          hints={game.hints.map((h) => (
            <p className="error" key={h}>
              {h}
            </p>
          ))}
          actions={
            actions.length > 0 && (
              <div className="actions" data-tutorial="flow-actions">
                {actions.map((c, i) => button(c, i === 0))}
              </div>
            )
          }
        />
      </TabsContent>
    );
  return (
    <TabsContent value="flow">
      {game.phase !== 'lobby' && rite}
      {game.character && (
        <RoleTipsPanel
          tips={game.character.tips}
          script={game.script}
          roleId={game.character.id}
          session={`${game.code}:${game.me}`}
        />
      )}
      {game.phase === 'lobby' && (
        <div data-tutorial="seating">
          <TableSeating game={game} refresh={refresh} />
        </div>
      )}
      <div className="workspace-grid flow-dashboard">
        {(game.host ||
          game.phase !== 'night' ||
          core.length > 0 ||
          game.hints.length > 0) && (
          <section
            className={'panel flow-panel' + (flash ? ' rite-flash' : '')}
            data-tutorial="flow-panel"
          >
            {game.phase === 'lobby' ? (
              <>
                <h2>Invite your players.</h2>
                <p className="muted">
                  {'Share the code ' +
                    game.code +
                    (game.script === 'holyMoonStars'
                      ? '. Players join on their own devices. Randomly assign roles below, or choose each character manually in Seats.'
                      : '. Players join on their own devices. Choose a role preset below, or build the role set in Seats, then place each role on a seat.')}
                </p>
                <p data-tutorial="script">
                  <strong>Selected script:</strong> {game.scriptName}
                </p>
                <p>
                  <strong>Storyteller:</strong> {game.hostName}
                </p>
                <div className="code-display" data-tutorial="session-code">
                  {game.code}
                </div>
                {game.host && !game.sandboxHost && (
                  <ShareInvite code={game.code} />
                )}
                <RolePresets
                  game={game}
                  refresh={refresh}
                  onEdit={() => setActiveTab('seats')}
                />
                {game.host && (
                  <div className="checklist">
                    <button
                      className="secondary"
                      onClick={() => setActiveTab('seats')}
                    >
                      Manually assign roles
                    </button>
                    {game.issues.length ? (
                      game.issues.map((s) => (
                        <p key={s}>
                          <GlossaryText text={s} />
                        </p>
                      ))
                    ) : (
                      <p>All setup checks passed. Ready to deal.</p>
                    )}
                  </div>
                )}
                <div data-tutorial="invite-friends">
                  <InviteFriends code={game.code} />
                </div>
              </>
            ) : game.phase === 'night' ? (
              game.host ? (
                <>
                  <h2>
                    {pendingDeath
                      ? pendingDeath.title
                      : game.pendingBodyguard
                        ? 'Waiting for the Bodyguard'
                        : first?.name || 'The night is complete.'}
                  </h2>
                  <p className="muted">
                    {pendingDeath
                      ? 'Resolve this death before the next night task: prevention, then any triggered abilities.'
                      : game.pendingBodyguard
                        ? `${game.pendingBodyguard} has been told who will die and may take their place.`
                        : first
                          ? game.nightConfirmation?.choice
                            ? 'The player sent their choice. Open the action to review and confirm it.'
                            : 'Waiting for the player’s choice, or open the action to enter it yourself.'
                          : 'Review the town, then announce dawn.'}
                  </p>
                  <ol className="night-list">
                    {game.tasks.map((t, i) => (
                      <li
                        key={t.key}
                        className={
                          t.done
                            ? 'completed'
                            : first?.key === t.key
                              ? 'current'
                              : ''
                        }
                      >
                        <span>
                          {t.done ? '✓' : String(i + 1).padStart(2, '0')}
                        </span>
                        {t.name}
                        <small>
                          {t.done
                            ? 'Complete'
                            : first?.key === t.key
                              ? 'Up next'
                              : ''}
                        </small>
                      </li>
                    ))}
                  </ol>
                </>
              ) : null
            ) : (
              <>
                <h2>
                  {game.active
                    ? name(game.active.target) + ' is nominated'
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
                  {game.active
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
                {nominating?.action === 'nominate' &&
                  game.phase === 'nomination' && (
                    <div className="ballot-callout ballot-status">
                      <p>You nominated {name(nominating.target)}.</p>
                    </div>
                  )}
                {game.active && (
                  <div className="ballot-callout ballot-status">
                    <p>
                      {game.phase === 'defense'
                        ? 'Defense is in progress.'
                        : game.host
                          ? 'Votes are visible to everyone.'
                          : !game.active.eligible.includes(game.me)
                            ? 'You do not vote on this nomination.'
                            : !game.active.myVoteSubmitted
                              ? 'Your vote has not been submitted.'
                              : game.active.myVote === null
                                ? 'Your vote: ABSTAIN'
                                : game.active.myVote
                                  ? 'Your vote: YES'
                                  : 'Your vote: NO'}
                    </p>
                    {voteControl &&
                      (game.active.myVoteSubmitted
                        ? button({ ...voteControl, title: 'Change your vote' })
                        : button(voteControl, true))}
                  </div>
                )}
                {game.active && game.phase === 'voting' && (
                  <section className="public-votes" aria-label="Live votes">
                    <h3>
                      Live votes ·{' '}
                      {
                        game.active.eligible.filter((id) =>
                          Object.hasOwn(game.active!.votes, id),
                        ).length
                      }
                      /{game.active.eligible.length} answered
                    </h3>
                    <p className="muted">
                      Voting ends as soon as all eligible players answer. The
                      nominee does not vote. After voting, nominations resume
                      with 30 extra seconds.
                    </p>
                    {game.players.map((p) => (
                      <div className="membership-row" key={p.id}>
                        <span>{p.name}</span>
                        <strong>
                          {p.id === game.active!.target
                            ? 'Nominee'
                            : !game.active!.eligible.includes(p.id)
                              ? 'Not voting'
                              : game.active!.votes[p.id] === true
                                ? 'Yes'
                                : game.active!.votes[p.id] === false
                                  ? 'No'
                                  : game.active!.votes[p.id] === null
                                    ? 'Abstained'
                                    : 'Waiting'}
                        </strong>
                        {game.host && game.active!.eligible.includes(p.id) && (
                          <StorytellerVote
                            player={p.id}
                            name={p.name}
                            ballot={game.active!.id}
                            vote={game.active!.votes[p.id]}
                            version={game.version}
                            completed={false}
                            refresh={refresh}
                          />
                        )}
                      </div>
                    ))}
                  </section>
                )}
                {game.ballots.length > 0 && (
                  <div className="ballots">
                    {game.ballots.map((b) => (
                      <div key={b.id}>
                        <span>{name(b.target)}</span>
                        <strong>
                          {b.count} <small>yes</small>
                        </strong>
                        <details className="ballot-vote-details">
                          <summary>View submitted votes</summary>
                          <p className="muted">
                            Character rules may affect the counted total.
                            Unanswered votes are recorded as abstentions when
                            voting closes.
                          </p>
                          {b.correctable && (
                            <p className="hint">
                              Storyteller: change a vote below before the next
                              nomination. Totals update immediately.
                            </p>
                          )}
                          {Object.entries(b.votes).map(([id, yes]) => (
                            <div className="ballot-vote-row" key={id}>
                              <span>{name(id)}:</span>{' '}
                              <span>
                                {id === b.target
                                  ? 'Nominee · not counted'
                                  : yes === null
                                    ? 'Abstained'
                                    : yes
                                      ? 'Yes'
                                      : 'No'}
                              </span>
                              {b.correctable && b.eligible.includes(id) && (
                                <StorytellerVote
                                  player={id}
                                  name={name(id)}
                                  ballot={b.id}
                                  vote={yes}
                                  version={game.version}
                                  completed={true}
                                  refresh={refresh}
                                />
                              )}
                            </div>
                          ))}
                        </details>
                      </div>
                    ))}
                    <p>
                      {game.leader.tied
                        ? 'Tied for the lead · no execution'
                        : game.leader.target
                          ? game.leader.name + ' leads the vote'
                          : 'No qualifying nominee'}
                    </p>
                  </div>
                )}
              </>
            )}
            {game.hints.map((h) => (
              <p className="error" key={h}>
                {h}
              </p>
            ))}
            <div className="actions" data-tutorial="flow-actions">
              {actions.map((c, i) => button(c, i === 0))}
            </div>
          </section>
        )}
        {!game.host && game.phase !== 'lobby' && game.character && (
          <section className="panel character-panel">
            <button
              className="secondary full"
              data-tutorial="character-reveal"
              onClick={() => setRevealed(!revealed)}
            >
              {revealed ? 'Hide character' : 'Reveal my character'}
            </button>
            {revealed && (
              <div className="character-reveal">
                <h2>
                  <RoleName
                    id={game.character.id ?? ''}
                    fallback={game.character.name}
                  />
                </h2>
                <p className="alignment">{game.character.alignment} team</p>
                <p>
                  <RoleAbility
                    id={game.character.id}
                    fallback={game.character.description}
                  />
                </p>
              </div>
            )}
          </section>
        )}
      </div>
    </TabsContent>
  );
}
