'use client';
import { useId } from 'react';
import { GlossaryText } from '@/components/glossary-text';
import { RolePresets } from '@/components/role-presets';
import { ShareInvite } from '@/components/share-invite';
import { InviteFriends } from '@/components/social/invite-friends';
import { TablePlayers } from '@/components/table-players';
import { seatedText, unseatedText } from '@/lib/game/seat-order';
import { type TableContext } from './display.tsx';

// Sandbox seat controls: secondary actions in the Players card.
const DUMMY_ACTIONS = ['addDummy', 'removeDummy'];

/**
 * The Storyteller's Lobby tab. It leads with the players: who has joined,
 * where they sit and who still needs a seat, with the seat order, removing a
 * player, the invite and the Sandbox's dummy seats. The session setup and the
 * deal follow; the deal stays disabled, naming them, while anyone has no
 * seat.
 */
export function HostLobby({
  game,
  refresh,
  core,
  setActiveTab,
  button,
  flash,
}: Pick<
  TableContext,
  'game' | 'refresh' | 'core' | 'setActiveTab' | 'button' | 'flash'
>) {
  const titleId = useId();
  const reasonId = useId();
  const addDummy = core.find((c) => c.action === 'addDummy');
  const start = core.find((c) => c.action === 'start');
  const setup = core.filter(
    (c) => c !== start && !DUMMY_ACTIONS.includes(c.action),
  );
  const unseated = unseatedText(game.players);
  return (
    <div className="host-lobby">
      <section
        className="panel players-panel"
        aria-labelledby={titleId}
        data-tutorial="host-players"
      >
        <div className="players-heading">
          <h2 id={titleId}>Players</h2>
          <span className="players-count">{seatedText(game.players)}</span>
        </div>
        <TablePlayers game={game} refresh={refresh} mode="manage" />
        <div className="players-invite" data-tutorial="session-code">
          {!game.sandboxHost && (
            <p className="muted">
              Players join on their own phones with the code {game.code}.
            </p>
          )}
          <div className="actions">
            {!game.sandboxHost && <ShareInvite code={game.code} />}
            {addDummy && button(addDummy)}
          </div>
          {!game.sandboxHost && (
            <div data-tutorial="invite-friends">
              <InviteFriends code={game.code} />
            </div>
          )}
        </div>
      </section>
      <section
        className={
          'panel flow-panel lobby-setup' + (flash ? ' rite-flash' : '')
        }
        data-tutorial="flow-panel"
      >
        <h2>Session setup</h2>
        <p className="muted">
          {game.script === 'holyMoonStars'
            ? 'Randomly assign roles below, or choose each character manually in Seats.'
            : 'Choose a role preset below, or build the role set in Seats, then place each role on a seat.'}
        </p>
        <p data-tutorial="script">
          <strong>Selected script:</strong> {game.scriptName}
        </p>
        <p>
          <strong>Storyteller:</strong> {game.hostName}
        </p>
        <RolePresets
          game={game}
          refresh={refresh}
          onEdit={() => setActiveTab('seats')}
        />
        <div className="checklist">
          <button className="secondary" onClick={() => setActiveTab('seats')}>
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
        <div className="actions" data-tutorial="flow-actions">
          {setup.map((c) => button(c))}
          {start &&
            (unseated ? (
              <button
                type="button"
                className="primary"
                disabled
                aria-describedby={reasonId}
              >
                {start.title}
              </button>
            ) : (
              button(start, true)
            ))}
        </div>
        {start && unseated && (
          <p className="hint" id={reasonId}>
            {unseated}
          </p>
        )}
      </section>
    </div>
  );
}
