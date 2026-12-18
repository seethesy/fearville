'use client';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { GripVertical, LoaderCircle } from 'lucide-react';
import { PlayerAvatar } from './player-avatar';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './ui/alert-dialog';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import { seatOrder } from '@/lib/game/seat-order';
import type { GameView } from '@/lib/game/view';

type Player = GameView['players'][number];

/**
 * - `manage`: the Storyteller's Lobby tab. Change the seat order and remove
 *   a player (behind a confirmation).
 * - `order`: change the seat order only; nobody can be removed here.
 * - `view`: read-only (the seated-count dialog).
 */
export type TablePlayersMode = 'manage' | 'order' | 'view';

// Drag data of a seat handle; other drop targets (role placement) ignore it.
const SEAT_DRAG = 'application/x-fearville-seat';

type RowDragEvent = DragEvent<HTMLLIElement>;
/** A row's own drop target for other drag data (the Seats step's roles). */
export type RowDrop = {
  className?: string;
  onDragOver?: (event: RowDragEvent) => void;
  onDragLeave?: (event: RowDragEvent) => void;
  onDrop?: (event: RowDragEvent) => void;
};

/**
 * Everyone who has joined the lobby: the seated players in seat order, then
 * those with no seat yet. Outside `view`, the Storyteller changes the seat
 * order here: tap a seat number and then another seat (or its Move here),
 * drag a seat number onto another player, or press the arrow keys on a seat
 * number. The player ends in that seat and the others shift. A player
 * without a seat sits in the last seat with Seat, or wherever they are
 * dragged. Seats change only in the lobby; the server enforces it.
 */
export function TablePlayers({
  game,
  refresh,
  mode,
  slot,
  rowDrop,
  hint,
}: {
  game: GameView;
  refresh: () => Promise<void>;
  mode: TablePlayersMode;
  /** Shown after each player's name (the Seats step's role and curse). */
  slot?: (p: Player) => ReactNode;
  /** Each row also takes these drops; seat numbers keep their own. */
  rowDrop?: (p: Player) => RowDrop;
  /** Replaces the seat-order hint (another pick is held). */
  hint?: string;
}) {
  const actionFetch = useTableActions();
  const online = useTableOnline();
  const hintId = useId();
  const moveControl = game.controls.find((c) => c.action === 'moveSeat');
  const removeDummy = game.controls.find((c) => c.action === 'removeDummy');
  const ordering = mode !== 'view' && !!moveControl;
  const removing = mode === 'manage' && game.host && game.phase === 'lobby';
  const { seated, waiting } = seatOrder(
    game.players.filter((p) => !p.departed),
  );
  // The seat number tapped first; the next seat tapped is where they go.
  const [pick, setPicked] = useState('');
  const [dragging, setDragging] = useState('');
  const [over, setOver] = useState('');
  // The player whose move waits for its ack.
  const [moving, setMoving] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [remove, setRemove] = useState<Player | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState('');
  const handles = useRef(new Map<string, HTMLButtonElement>());
  const refocus = useRef('');
  const busy = !!moving || !online;
  // A pick lapses when its player leaves the seat order.
  const pickedPlayer = seated.find((p) => p.id === pick);
  const picked = pickedPlayer?.id ?? '';

  // A moved row may be re-inserted in the list, which drops focus: keep it
  // on the moved player's seat number, so arrow keys can move them again.
  useEffect(() => {
    const id = refocus.current;
    if (!id) return;
    const handle = handles.current.get(id);
    if (handle && document.activeElement !== handle) handle.focus();
    if (!moving) refocus.current = '';
  }, [game, moving]);

  async function move(player: string, seat: number) {
    if (!ordering || busy) return;
    setPicked('');
    setMoving(player);
    setError('');
    refocus.current = player;
    try {
      const response = await actionFetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'moveSeat',
          player,
          seat,
          version: game.version,
          phaseToken: moveControl?.fields.find((f) => f.key === 'phaseToken')
            ?.value,
        }),
      });
      const data = (await response.json()) as {
        error?: string;
        summary?: string;
      };
      if (!response.ok) throw Error(data.error || 'Could not move the player.');
      setStatus(data.summary ?? '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not move the player.');
    } finally {
      await refresh();
      setMoving('');
    }
  }

  async function confirmRemove(player: Player) {
    setRemoveBusy(true);
    setRemoveError('');
    try {
      // A Sandbox dummy seat leaves with the Sandbox's own command, which
      // keeps the seats whole; anyone else leaves through membership.
      const dummy = game.sandbox && player.dummy && removeDummy;
      const response = dummy
        ? await actionFetch('/api/game', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'removeDummy',
              player: player.id,
              version: game.version,
              phaseToken: removeDummy.fields.find((f) => f.key === 'phaseToken')
                ?.value,
            }),
          })
        : await fetch('/api/session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'remove', player: player.id }),
          });
      const data = (await response.json()) as { error?: string };
      if (!response.ok)
        throw Error(data.error || 'Unable to update the table.');
      setRemove(null);
      setStatus(`${player.name} was removed.`);
      await refresh();
    } catch (e) {
      setRemoveError(
        e instanceof Error ? e.message : 'Connection failed. Try again.',
      );
    } finally {
      setRemoveBusy(false);
    }
  }

  function dragStart(event: DragEvent<HTMLButtonElement>, player: string) {
    if (busy) return event.preventDefault();
    event.dataTransfer.setData(SEAT_DRAG, player);
    event.dataTransfer.effectAllowed = 'move';
    const row = event.currentTarget.closest('li');
    if (row) event.dataTransfer.setDragImage(row, 28, 28);
    setPicked('');
    setDragging(player);
  }
  function dragEnd() {
    setDragging('');
    setOver('');
  }
  // Seated rows take a dragged seat number; the player lands in that seat.
  const dropTarget = (p: Player, seat: number) =>
    ordering
      ? {
          onDragOver: (event: DragEvent<HTMLLIElement>) => {
            if (!event.dataTransfer.types.includes(SEAT_DRAG)) return;
            if (dragging === p.id) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            if (over !== p.id) setOver(p.id);
          },
          onDragLeave: (event: DragEvent<HTMLLIElement>) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node))
              setOver((current) => (current === p.id ? '' : current));
          },
          onDrop: (event: DragEvent<HTMLLIElement>) => {
            const player = event.dataTransfer.getData(SEAT_DRAG);
            event.preventDefault();
            dragEnd();
            if (player && player !== p.id) void move(player, seat);
          },
        }
      : {};
  // The seat-order drop handlers and the caller's, on one row.
  const rowTarget = (p: Player, seat: number) => {
    const own: RowDrop = seat ? dropTarget(p, seat) : {};
    const other = rowDrop?.(p) ?? {};
    return {
      onDragOver: (event: RowDragEvent) => {
        own.onDragOver?.(event);
        other.onDragOver?.(event);
      },
      onDragLeave: (event: RowDragEvent) => {
        own.onDragLeave?.(event);
        other.onDragLeave?.(event);
      },
      onDrop: (event: RowDragEvent) => {
        own.onDrop?.(event);
        other.onDrop?.(event);
      },
    };
  };

  function keyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === 'Escape' && picked) {
      event.preventDefault();
      setPicked('');
      return;
    }
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const seat = index + 1 + (event.key === 'ArrowUp' ? -1 : 1);
    if (seat >= 1 && seat <= seated.length) void move(seated[index].id, seat);
  }

  const removeButton = (p: Player) =>
    removing && (
      <button
        type="button"
        className="danger"
        aria-label={`Remove ${p.name}`}
        disabled={!online || removeBusy}
        onClick={() => {
          setRemoveError('');
          setRemove(p);
        }}
      >
        Remove
      </button>
    );

  const name = (p: Player) => <span className="player-row-name">{p.name}</span>;

  return (
    <div className="table-players">
      {((ordering && seated.length > 1) || hint) && (
        <p className="hint" id={hintId} aria-live="polite">
          {pickedPlayer
            ? `Choose a seat for ${pickedPlayer.name}, or tap their seat number again to cancel.`
            : (hint ??
              'To change the seat order, tap a seat number and then another seat, drag it, or use the arrow keys.')}
        </p>
      )}
      {game.players.length === 0 && (
        <p className="muted">No one has joined yet.</p>
      )}
      {seated.length > 0 && (
        <ol className="players-list" aria-label="Seat order">
          {seated.map((p, index) => {
            const seat = index + 1;
            const target = !!pickedPlayer && p.id !== picked;
            return (
              <li
                key={p.id}
                className={
                  'player-row' +
                  (p.id === picked ? ' is-picked' : '') +
                  (p.id === over ? ' is-over' : '') +
                  (p.id === dragging ? ' is-dragging' : '') +
                  (rowDrop?.(p).className ? ' ' + rowDrop(p).className : '')
                }
                {...rowTarget(p, seat)}
              >
                {ordering ? (
                  <button
                    type="button"
                    ref={(el) => {
                      if (el) handles.current.set(p.id, el);
                      else handles.current.delete(p.id);
                    }}
                    className={
                      'seat-handle' + (moving === p.id ? ' action-pending' : '')
                    }
                    draggable={!busy}
                    aria-pressed={p.id === picked}
                    aria-disabled={busy || undefined}
                    aria-busy={moving === p.id || undefined}
                    aria-label={`Move ${p.name}, seat ${p.seat}`}
                    aria-describedby={seated.length > 1 ? hintId : undefined}
                    onClick={() => {
                      if (busy) return;
                      if (target) void move(picked, seat);
                      else setPicked(p.id === picked ? '' : p.id);
                    }}
                    onKeyDown={(event) => keyDown(event, index)}
                    onDragStart={(event) => dragStart(event, p.id)}
                    onDragEnd={dragEnd}
                  >
                    {moving === p.id ? (
                      <LoaderCircle
                        className="action-spinner"
                        aria-hidden="true"
                      />
                    ) : (
                      <GripVertical aria-hidden="true" />
                    )}
                    <span>{p.seat}</span>
                  </button>
                ) : (
                  <span className="seat-number">
                    <span className="sr-only">Seat </span>
                    {p.seat}
                  </span>
                )}
                <PlayerAvatar avatar={p.avatar} id={p.id} />
                {name(p)}
                {target ? (
                  <button
                    type="button"
                    className="secondary"
                    aria-label={`Move ${pickedPlayer.name} to seat ${seat}`}
                    disabled={busy}
                    onClick={() => void move(picked, seat)}
                  >
                    Move here
                  </button>
                ) : (
                  <>
                    {slot?.(p)}
                    {removeButton(p)}
                  </>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {waiting.length > 0 && (
        <section className="players-waiting" aria-labelledby={`${hintId}-w`}>
          <h3 id={`${hintId}-w`}>No seat yet</h3>
          <ul className="players-list">
            {waiting.map((p) => (
              <li
                key={p.id}
                className={
                  'player-row is-waiting' +
                  (rowDrop?.(p).className ? ' ' + rowDrop(p).className : '')
                }
                {...rowTarget(p, 0)}
              >
                {ordering ? (
                  <button
                    type="button"
                    ref={(el) => {
                      if (el) handles.current.set(p.id, el);
                      else handles.current.delete(p.id);
                    }}
                    className={
                      'seat-handle is-waiting' +
                      (moving === p.id ? ' action-pending' : '')
                    }
                    draggable={!busy}
                    aria-disabled={busy || undefined}
                    aria-busy={moving === p.id || undefined}
                    aria-label={`Seat ${p.name} in the last seat`}
                    onClick={() => {
                      if (!busy) void move(p.id, seated.length + 1);
                    }}
                    onDragStart={(event) => dragStart(event, p.id)}
                    onDragEnd={dragEnd}
                  >
                    Seat
                  </button>
                ) : (
                  <span className="seat-number" aria-hidden="true">
                    –
                  </span>
                )}
                <PlayerAvatar avatar={p.avatar} id={p.id} />
                {name(p)}
                {slot?.(p)}
                {removeButton(p)}
              </li>
            ))}
          </ul>
        </section>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <output className="sr-only">{status}</output>
      {removing && (
        <AlertDialog
          open={!!remove}
          onOpenChange={(open) => {
            if (!open && !removeBusy) setRemove(null);
          }}
        >
          <AlertDialogContent className="action-dialog">
            <AlertDialogHeader>
              <AlertDialogTitle>{`Remove ${remove?.name}?`}</AlertDialogTitle>
              <AlertDialogDescription>
                {game.sandbox && remove?.dummy && removeDummy
                  ? removeDummy.description
                  : 'Access to this seat will end. The seat will be removed from the lobby. Earlier game rewind points will be cleared.'}
              </AlertDialogDescription>
            </AlertDialogHeader>
            {removeError && (
              <p className="error" role="alert">
                {removeError}
              </p>
            )}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={removeBusy}>
                Cancel
              </AlertDialogCancel>
              <button
                type="button"
                className="danger"
                disabled={removeBusy}
                onClick={() => {
                  if (remove) void confirmRemove(remove);
                }}
              >
                {removeBusy ? 'Updating…' : 'Confirm'}
              </button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}
