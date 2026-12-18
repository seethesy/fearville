'use client';
import { NightRite } from '@/components/rite/night-rite';
import { ShareInvite } from '@/components/share-invite';
import { TableSeating } from '@/components/table-seating';
import { TabsContent } from '@/components/ui/tabs';
import { InviteFriends } from '@/components/social/invite-friends';
import { RolePresets } from '@/components/role-presets';
import { GlossaryText } from '@/components/glossary-text';
import { type TableContext } from './display.tsx';
import { PlayerLobby } from './lobby.tsx';
import { PlayerNight, type Tonight } from './night.tsx';
import { StorytellerNight } from './night-tasks.tsx';
import { PlayerGame } from './day.tsx';
import { DayBallots } from './ballots.tsx';
import { StorytellerBallot } from './vote.tsx';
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
  submit,
  controlPending,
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
  | 'submit'
  | 'controlPending'
> & {
  tonight: Tonight;
  /** The server's time now. */
  serverTime: number;
}) {
  const rite = <NightRite key={`${game.code}:${game.me}:play`} game={game} />;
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
                {core.map((c, i) => button(c, i === 0))}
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
        rite={rite}
      />
    );
  const voting = !!game.active && game.phase === 'voting';
  // The vote grid sets any player's vote, so the Storyteller's own vote
  // dialog is not offered beside it.
  const [primary, ...others] = core.filter((c) => c.action !== 'vote');
  return (
    <TabsContent value="flow">
      {game.phase === 'lobby' && (
        <div data-tutorial="seating">
          <TableSeating game={game} refresh={refresh} />
        </div>
      )}
      <div className="workspace-grid flow-dashboard">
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
              {!game.sandboxHost && <ShareInvite code={game.code} />}
              <RolePresets
                game={game}
                refresh={refresh}
                onEdit={() => setActiveTab('seats')}
              />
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
              <div data-tutorial="invite-friends">
                <InviteFriends code={game.code} />
              </div>
            </>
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
                {voting
                  ? `Nominated by ${name(game.active!.by)}.`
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
              {game.active && game.phase === 'defense' && (
                <div className="ballot-callout ballot-status">
                  <p>Defense is in progress.</p>
                </div>
              )}
              {voting && <StorytellerBallot game={game} refresh={refresh} />}
              <DayBallots game={game} name={name} refresh={refresh} />
            </>
          )}
          {game.hints.map((h) => (
            <p className="error" key={h}>
              {h}
            </p>
          ))}
          {voting ? (
            // While a vote runs the phase's next step stands apart from the
            // rest; the grid above records each player's vote.
            <div className="actions vote-actions" data-tutorial="flow-actions">
              {primary && button(primary, true)}
              {others.length > 0 && (
                <div className="secondary-actions">
                  {others.map((c) => button(c))}
                </div>
              )}
            </div>
          ) : (
            <div className="actions" data-tutorial="flow-actions">
              {core.map((c, i) => button(c, i === 0))}
            </div>
          )}
        </section>
      </div>
      {game.phase !== 'lobby' && rite}
    </TabsContent>
  );
}
