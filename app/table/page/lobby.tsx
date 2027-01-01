'use client';
import { useId, useRef, useState, type ReactNode } from 'react';
import { ScrollText } from 'lucide-react';
import { PlayerAvatar } from '@/components/player-avatar';
import { StorytellerFace } from '@/components/storyteller-face';
import { PushOffer } from '@/components/push-offer';
import { ShareInvite } from '@/components/share-invite';
import { showNotice } from '@/components/short-notice';
import { InviteFriends } from '@/components/social/invite-friends';
import { SeatRing, type RingSeat } from '@/components/table-marks/seat-ring';
import { Sheet } from '@/components/ui/sheet';
import { useAccount } from '@/components/hub/account-context';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import type { GameView } from '@/lib/game/view';
import type { Control } from '@/lib/game/types';
import { AiTableFacts } from '@/components/ai-table-facts';
import { ListeningQuestion } from '@/components/online/listening';
import { OrganizerRated, TableFacts } from '@/components/this-table';
import { CodeChip } from './banner.tsx';
import { lobbySeats } from './lobby-seats.ts';
import { useRingAtFire } from './use-ring-at-fire.ts';

/** Who the lobby waits for at a table the AI Storyteller runs. */
function aiWaiting(ai: NonNullable<GameView['storyteller']>, seated: boolean) {
  if (!ai.organizerName) return 'No game can start at this table.';
  if (!seated) return 'Choose a seat. The game needs everyone seated.';
  if (ai.startIssue) return ai.startIssue;
  return ai.organizer
    ? 'Everyone is seated. Start the game when the table is ready.'
    : `Everyone is seated. Waiting for ${ai.organizerName} to start the game.`;
}

type LobbySheet = 'seat' | 'people' | 'invite';

/**
 * A player's lobby while they wait for the deal: everyone in a ring round the
 * square's fire with their own seat lit, how many are seated, how the table
 * plays and who it waits for, then what they can do. A tap on an empty stump moves them
 * there, one on their own seat opens it, and one on another player names
 * them.
 */
export function PlayerLobby({
  game,
  refresh,
  openRules,
  openLook,
  actions,
  button,
}: {
  game: GameView;
  refresh: () => Promise<void>;
  openRules: () => void;
  /** Opens the page where a player changes their name and picture. */
  openLook: () => void;
  actions: Control[];
  button: (control: Control, primary?: boolean) => ReactNode;
}) {
  const actionFetch = useTableActions();
  const online = useTableOnline();
  // The tapped seat shows its pending state until the ack.
  const [sending, setSending] = useState<number | 'leave' | null>(null);
  const [error, setError] = useState('');
  const [sheet, setSheet] = useState<LobbySheet | null>(null);
  const table = useRef<HTMLElement>(null);
  const waitingId = useId();
  useRingAtFire(table);
  const busy = sending !== null || !online;
  const me = game.players.find((p) => p.id === game.me);
  const ai = game.storyteller;
  const { count, seated, waiting } = lobbySeats(game.players);
  // The organizer's start leads; the table's other actions follow the invite.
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
  const leaveSeat = () => {
    setSheet(null);
    void act('leaveSeat');
  };

  const seats: RingSeat[] = Array.from({ length: count }, (_, i) => {
    const seat = i + 1;
    const player = game.players.find((p) => p.seat === seat);
    return {
      seat,
      player,
      mine: !!player && player.id === game.me,
      pending: sending === seat,
      note: player ? undefined : me?.seat ? 'move here' : 'sit here',
    };
  });
  const tapSeat = ({ seat, player, mine }: RingSeat) => {
    if (mine) setSheet('seat');
    else if (player) showNotice(`Seat ${seat}: ${player.name}`);
    else void act('claimSeat', seat);
  };
  const open = seats.some((s) => !s.player);

  return (
    <div className="player-lobby">
      <section
        className="lobby-table"
        aria-label="The table"
        data-tutorial="seating"
        ref={table}
      >
        <SeatRing
          label="Seats"
          seats={seats}
          onSeat={tapSeat}
          disabled={busy}
        />
      </section>

      <section className="lobby-status" aria-label="Who is here">
        <button
          type="button"
          className="lobby-count"
          aria-haspopup="dialog"
          onClick={() => setSheet('people')}
        >
          <b className="figure">{seated.length}</b> of{' '}
          <b className="figure">{count}</b> seated
        </button>
        <TableFacts game={game} />
        <p id={waitingId}>
          {ai
            ? aiWaiting(ai, !!me?.seat)
            : me?.seat
              ? `Waiting for ${game.hostName} to deal the roles.`
              : `${game.hostName} deals the roles once everyone has a seat.`}
        </p>
        {!me?.seat ? (
          <p className="lobby-hint">Tap a seat to sit down</p>
        ) : (
          open && <p className="lobby-hint">Tap an empty seat to move</p>
        )}
        {waiting.length > 0 && (
          <ul className="lobby-waiting" aria-label="No seat yet">
            {waiting.map((p) => (
              <li key={p.id}>
                <PlayerAvatar
                  avatar={p.avatar}
                  backdrop={p.backdrop}
                  id={p.id}
                />
                {p.id === game.me ? 'You' : p.name}
              </li>
            ))}
          </ul>
        )}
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
      </section>

      <div className="lobby-actions">
        {start &&
          (start.reason ? (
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
          ))}
        <button
          type="button"
          className={start ? 'secondary' : 'primary'}
          aria-haspopup="dialog"
          data-tutorial="invite-friends"
          onClick={() => setSheet('invite')}
        >
          Invite
        </button>
        {!!me?.seat && (
          <button
            type="button"
            className={
              'secondary' + (sending === 'leave' ? ' action-pending' : '')
            }
            aria-busy={sending === 'leave' || undefined}
            disabled={busy}
            onClick={leaveSeat}
          >
            {sending === 'leave' ? 'Sending…' : 'Leave seat'}
          </button>
        )}
        {others.map((c) => button(c))}
      </div>

      <div className="lobby-pair">
        <div className="panel">
          <StorytellerFace
            name={game.hostName}
            avatar={game.hostAvatar}
            backdrop={game.hostBackdrop}
          />
        </div>
        <button
          type="button"
          className="panel lobby-roles"
          data-tutorial="script"
          onClick={openRules}
        >
          <ScrollText aria-hidden="true" />
          <span>
            <strong>
              <span className="sr-only">Browse this script’s roles</span>
              <span aria-hidden="true">Roles</span>
            </strong>
            <small>{game.scriptName}</small>
          </span>
        </button>
      </div>

      {!!me?.seat && !game.sandboxHost && (
        <PushOffer>
          Your phone can tell you when night falls, a vote opens or it is your
          turn.
        </PushOffer>
      )}

      {ai && <AiTable {...{ ai, game, refresh }} />}

      <Sheet
        open={sheet === 'seat'}
        onOpenChange={(next) => setSheet(next ? 'seat' : null)}
        title={me?.seat ? `Seat ${me.seat}` : 'Your seat'}
        footer={
          <button
            type="button"
            className="secondary full"
            disabled={busy}
            onClick={leaveSeat}
          >
            Leave seat
          </button>
        }
      >
        {me && (
          <div className="lobby-own">
            <PlayerAvatar
              avatar={me.avatar}
              backdrop={me.backdrop}
              id={me.id}
            />
            <strong>{me.name}</strong>
            <button
              type="button"
              className="primary"
              onClick={() => {
                setSheet(null);
                openLook();
              }}
            >
              Change name or picture
            </button>
          </div>
        )}
      </Sheet>
      <Sheet
        open={sheet === 'people'}
        onOpenChange={(next) => setSheet(next ? 'people' : null)}
        title="At the table"
      >
        <ul className="lobby-people">
          {[...seated, ...waiting].map((p) => (
            <li key={p.id} data-mine={p.id === game.me || undefined}>
              <PlayerAvatar avatar={p.avatar} backdrop={p.backdrop} id={p.id} />
              <strong>
                {p.name}
                {p.id === game.me && <span className="sr-only"> (you)</span>}
              </strong>
              <span>{p.seat ? `Seat ${p.seat}` : 'No seat yet'}</span>
            </li>
          ))}
        </ul>
      </Sheet>
      <Sheet
        open={sheet === 'invite'}
        onOpenChange={(next) => setSheet(next ? 'invite' : null)}
        title="Invite"
      >
        <Invite game={game} />
      </Sheet>
    </div>
  );
}

/** The code, the link and, for a member, their friends. */
function Invite({ game }: { game: GameView }) {
  const { state: account } = useAccount();
  return (
    <div className="lobby-invite">
      <p>Friends join with this code.</p>
      <CodeChip code={game.code} />
      {!game.sandboxHost && <ShareInvite code={game.code} />}
      {/* Guests have no friends list: the code and the link are theirs. */}
      {account?.account && <InviteFriends code={game.code} />}
    </div>
  );
}

/** What a table the AI Storyteller runs is, and who starts its games. */
function AiTable({
  ai,
  game,
  refresh,
}: {
  ai: NonNullable<GameView['storyteller']>;
  game: GameView;
  refresh: () => Promise<void>;
}) {
  return (
    <section className="panel" aria-labelledby="lobby-ai-title">
      <h2 id="lobby-ai-title">The AI Storyteller runs this table</h2>
      <AiTableFacts
        notice={{
          storyteller: 'ai',
          casual: ai.casual,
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
      <OrganizerRated {...{ game, refresh }} />
      <ListeningQuestion game={game} />
    </section>
  );
}
