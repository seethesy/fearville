'use client';
import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { Armchair, ScrollText, UserPlus } from 'lucide-react';
import { PlayerAvatar } from '@/components/player-avatar';
import { StorytellerFace } from '@/components/storyteller-face';
import { ShareInvite } from '@/components/share-invite';
import { InviteFriends } from '@/components/social/invite-friends';
import { useAccount } from '@/components/hub/account-context';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import type { GameView } from '@/lib/game/view';
import type { Control } from '@/lib/game/types';
import { lobbySeats, seatPoint } from './lobby-seats.ts';
import { AiTableFacts } from '@/components/ai-table-facts';

/** Who the lobby waits for at a table the AI Storyteller runs. */
function aiWaiting(ai: NonNullable<GameView['storyteller']>, seated: boolean) {
  if (!ai.organizerName) return 'No game can start at this table.';
  if (!seated) return 'Choose a seat. The game needs everyone seated.';
  if (ai.startIssue) return ai.startIssue;
  return ai.organizer
    ? 'Everyone is seated. Start the game when the table is ready.'
    : `Everyone is seated. Waiting for ${ai.organizerName} to start the game.`;
}

// A player's lobby while they wait for the deal: the seating circle first,
// with their own seat lit and every empty seat a tap target; their seat and
// who deals; what they can do; and everyone at the table.
export function PlayerLobby({
  game,
  refresh,
  openRules,
  actions,
  button,
}: {
  game: GameView;
  refresh: () => Promise<void>;
  openRules: () => void;
  actions: Control[];
  button: (control: Control, primary?: boolean) => ReactNode;
}) {
  const actionFetch = useTableActions();
  const online = useTableOnline();
  const { state: account } = useAccount();
  // The tapped seat shows its pending state until the ack.
  const [sending, setSending] = useState<number | 'leave' | null>(null);
  const [error, setError] = useState('');
  const [inviting, setInviting] = useState(false);
  const invitePanel = useId();
  const waitingId = useId();
  const busy = sending !== null || !online;
  const me = game.players.find((p) => p.id === game.me);
  const ai = game.storyteller;
  const { count, seated, waiting } = lobbySeats(game.players);
  // The organizer's start sits with their seat, apart from the other actions.
  const start = actions.find((c) => c.action === 'startAutomatic');
  const others = actions.filter((c) => c !== start);

  async function act(action: 'claimSeat' | 'leaveSeat', seat?: number) {
    setSending(seat ?? 'leave');
    setError('');
    try {
      const response = await actionFetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          seat,
          version: game.version,
          ...(game.sandboxHost ? { pov: game.me } : {}),
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok)
        throw Error(data.error || 'Unable to update your seat.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Try again.');
    } finally {
      await refresh();
      setSending(null);
    }
  }

  return (
    <div className="player-lobby">
      <section
        className="lobby-table"
        aria-labelledby="lobby-table-title"
        data-tutorial="seating"
      >
        <div className="lobby-ring-centre">
          <h2 id="lobby-table-title">The table</h2>
          <p>
            {me?.seat ? 'Tap an empty seat to move' : 'Tap a seat to sit down'}
          </p>
        </div>
        <ol
          className="lobby-ring"
          style={{ '--count': count } as CSSProperties}
        >
          {Array.from({ length: count }, (_, i) => {
            const seat = i + 1;
            const player = game.players.find((p) => p.seat === seat);
            const own = player?.id === game.me;
            return (
              <li
                key={seat}
                className={
                  'lobby-spot' +
                  (player ? '' : ' is-open') +
                  (own ? ' is-me' : '')
                }
                style={seatPoint(i, count)}
              >
                {player ? (
                  <>
                    <PlayerAvatar avatar={player.avatar} id={player.id} />
                    <span className="sr-only">
                      Seat {seat}: {player.name}
                      {own ? ' (you)' : ''}
                    </span>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    className={sending === seat ? 'action-pending' : undefined}
                    aria-busy={sending === seat || undefined}
                    aria-label={`${me?.seat ? 'Move to' : 'Claim'} seat ${seat}`}
                    onClick={() => void act('claimSeat', seat)}
                  >
                    {sending === seat ? '…' : seat}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      <section
        className="panel frame-gold lobby-you"
        aria-labelledby="lobby-you-title"
      >
        {me && <PlayerAvatar avatar={me.avatar} id={me.id} />}
        <div>
          <h2 id="lobby-you-title">
            {me?.seat ? `Seat ${me.seat} · you` : 'Choose a seat'}
          </h2>
          <p className="muted" id={waitingId}>
            {ai
              ? aiWaiting(ai, !!me?.seat)
              : me?.seat
                ? `Waiting for ${game.hostName} to deal the roles.`
                : `${game.hostName} deals the roles once everyone has a seat.`}
          </p>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {game.hints.map((h) => (
            <p className="error" key={h}>
              {h}
            </p>
          ))}
          {start && (
            <div className="actions">
              {start.reason ? (
                <button
                  type="button"
                  className="primary"
                  disabled
                  aria-describedby={waitingId}
                >
                  {start.title}
                </button>
              ) : (
                button(start, true)
              )}
            </div>
          )}
        </div>
      </section>

      <StorytellerFace name={game.hostName} avatar={game.hostAvatar} />

      <div className="lobby-actions">
        {me?.seat ? (
          <button
            type="button"
            className={
              'secondary' + (sending === 'leave' ? ' action-pending' : '')
            }
            aria-busy={sending === 'leave' || undefined}
            disabled={busy}
            onClick={() => void act('leaveSeat')}
          >
            <Armchair size={16} aria-hidden />
            {sending === 'leave' ? 'Sending…' : 'Leave seat'}
          </button>
        ) : null}
        <button
          type="button"
          className="secondary"
          aria-expanded={inviting}
          aria-controls={invitePanel}
          data-tutorial="invite-friends"
          onClick={() => setInviting(!inviting)}
        >
          <UserPlus size={16} aria-hidden />
          Invite a friend
        </button>
        <button
          type="button"
          className="secondary"
          data-tutorial="script"
          onClick={openRules}
        >
          <ScrollText size={16} aria-hidden />
          Browse this script’s roles
        </button>
        {others.map((c) => button(c))}
      </div>
      <div id={invitePanel} className="lobby-invite" hidden={!inviting}>
        <p className="muted">
          Friends join with the code {game.code} at the top of the screen.
        </p>
        {!game.sandboxHost && <ShareInvite code={game.code} />}
        {/* Guests have no friends list: the code and the link are theirs. */}
        {inviting && account?.account && <InviteFriends code={game.code} />}
      </div>

      {ai && (
        <section className="panel" aria-labelledby="lobby-ai-title">
          <h2 id="lobby-ai-title">The AI Storyteller runs this table</h2>
          <AiTableFacts
            notice={{
              storyteller: 'ai',
              casual: true,
              seats: ai.seats,
              minSeats: ai.minSeats,
              online: !!game.online,
              rite: ai.rite,
            }}
          />
          <p className="muted">
            {ai.organizerName
              ? ai.organizer
                ? 'You made this table, so you start its games. You play like everyone else and see only your own character.'
                : `${ai.organizerName} made this table and starts its games. They play like everyone else and see only their own character.`
              : 'The player who made this table has left, so no game can start here.'}
          </p>
        </section>
      )}

      <section
        className="panel lobby-roster"
        aria-labelledby="lobby-roster-title"
      >
        <div className="section-heading">
          <h2 id="lobby-roster-title">At the table</h2>
          <span className="muted">
            {seated.length} of {count} seated
          </span>
        </div>
        <ul>
          {[...seated, ...waiting].map((p) => (
            <li key={p.id} className={p.id === game.me ? 'is-me' : undefined}>
              <PlayerAvatar avatar={p.avatar} id={p.id} />
              <span className="lobby-roster-name">
                {p.name}
                {p.id === game.me && <span className="sr-only"> (you)</span>}
              </span>
              <small className="muted">
                {p.seat ? `Seat ${p.seat}` : 'No seat yet'}
              </small>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
