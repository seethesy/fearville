'use client';
// Everyone who has joined the lobby, as rows: the seated players in seat
// order, then those with no seat yet. The Storyteller changes the order by a
// row's handle (`useSeatOrder`): tap it and then another seat, drag it, or
// press the arrow keys on it. Without `order` the rows are only to read.
import { useId, type KeyboardEvent, type ReactNode } from 'react';
import { LoaderCircle, UserMinus } from 'lucide-react';
import { Grip } from './grip';
import { PlayerAvatar } from './player-avatar';
import type { useDragPlace } from '@/hooks/use-drag-place';
import type { SeatOrder } from '@/hooks/use-seat-order';
import { seatOrder } from '@/lib/game/seat-order';
import type { GameView } from '@/lib/game/view';

type Player = GameView['players'][number];

/** A player picked up by their handle. */
export type SeatItem = { kind: 'seat'; id: string };
export const isSeat = (item: { kind: string } | null): item is SeatItem =>
  item?.kind === 'seat';
/** The `data-drop` name of a player's row or place at the table. */
export const seatPlace = (id: string) => 'player:' + id;

export type SeatDrag = Pick<
  ReturnType<typeof useDragPlace<SeatItem>>,
  'over' | 'source'
> & { dragging: { kind: string; id: string } | null };

export function TablePlayers({
  game,
  order,
  drag,
  onRemove,
  slot,
  rowState,
  hint,
}: {
  game: GameView;
  /** The Storyteller changes the seats here. */
  order?: SeatOrder;
  /** What is being dragged on this page, and where it would land. */
  drag?: SeatDrag;
  /** Asks to take a player out of the lobby. */
  onRemove?: (p: Player) => void;
  /** Shown after each player's name (the Seats step's role and curse). */
  slot?: (p: Player) => ReactNode;
  /** The row takes what is held, or cannot. */
  rowState?: (p: Player) => 'open' | 'blocked' | undefined;
  /** Replaces the line about the seat order (another pick is held). */
  hint?: ReactNode;
}) {
  const hintId = useId();
  const { seated, waiting } =
    order ?? seatOrder(game.players.filter((p) => !p.departed));
  const able = !!order?.able;
  const picked = order?.picked;
  const dragging = drag && isSeat(drag.dragging) ? drag.dragging.id : '';

  function keyDown(event: KeyboardEvent<HTMLButtonElement>, p: Player) {
    if (event.key === 'Escape' && picked) {
      event.preventDefault();
      order?.pick('');
      return;
    }
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    order?.step(p.id, event.key === 'ArrowUp' ? -1 : 1, 'row:' + p.id);
  }

  /** The seat number: the row's handle while the order can change. */
  const handle = (p: Player) => {
    if (!order || !able)
      return (
        <span className="seat-number">
          <span className="sr-only">{p.seat ? 'Seat ' : 'No seat'}</span>
          {p.seat || ''}
        </span>
      );
    const moving = order.moving === p.id;
    const held = picked?.id === p.id;
    const sits = p.seat > 0;
    return (
      <button
        type="button"
        className={
          'seat-handle' +
          (sits ? '' : ' is-waiting') +
          (moving ? ' action-pending' : '')
        }
        {...drag?.source({ kind: 'seat', id: p.id }, { grip: true })}
        data-seat-handle={'row:' + p.id}
        aria-pressed={sits ? held : undefined}
        aria-disabled={order.busy || undefined}
        aria-busy={moving || undefined}
        aria-label={
          sits
            ? `Move ${p.name}, seat ${p.seat}`
            : `Seat ${p.name} in the last seat`
        }
        aria-describedby={seated.length > 1 ? hintId : undefined}
        onClick={() => {
          if (order.busy) return;
          if (!sits) void order.move(p.id, seated.length + 1);
          else if (picked && !held) order.moveOnto(picked.id, p.id);
          else order.pick(held ? '' : p.id);
        }}
        onKeyDown={(event) => keyDown(event, p)}
      >
        {moving ? (
          <LoaderCircle className="action-spinner" aria-hidden="true" />
        ) : (
          sits && <Grip />
        )}
        <span>{sits ? p.seat : 'Seat'}</span>
      </button>
    );
  };

  const row = (p: Player) => {
    const target = !!picked && p.id !== picked.id && p.seat > 0;
    const state = target ? 'open' : rowState?.(p);
    return (
      <li
        key={p.id}
        className={
          'player-row' +
          (p.seat ? '' : ' is-waiting') +
          (slot ? ' has-slot' : '') +
          (p.id === picked?.id ? ' is-picked' : '') +
          (p.id === dragging ? ' is-dragging' : '')
        }
        data-state={state}
        data-over={drag?.over === seatPlace(p.id) || undefined}
        data-drop={drag ? seatPlace(p.id) : undefined}
        data-drag-item={drag ? '' : undefined}
      >
        {handle(p)}
        <PlayerAvatar avatar={p.avatar} backdrop={p.backdrop} id={p.id} />
        <span className="player-row-name">{p.name}</span>
        {target ? (
          <button
            type="button"
            className="place-here"
            aria-label={`Move ${picked.name} to seat ${p.seat}`}
            disabled={order?.busy}
            onClick={() => order?.moveOnto(picked.id, p.id)}
          >
            Move here
          </button>
        ) : (
          <>
            {slot?.(p)}
            {onRemove && (
              <button
                type="button"
                className="icon-button"
                aria-label={`Remove ${p.name}`}
                onClick={() => onRemove(p)}
              >
                <UserMinus aria-hidden="true" />
              </button>
            )}
          </>
        )}
      </li>
    );
  };

  return (
    <div className="table-players">
      {((able && seated.length > 1) || hint) && (
        <p className="hint" id={hintId} aria-live="polite">
          {picked
            ? `Choose a seat for ${picked.name}, or tap their seat number again to cancel.`
            : (hint ??
              'To change the seat order, drag a seat number, tap it and then another seat, or use the arrow keys.')}
        </p>
      )}
      {!seated.length && !waiting.length && (
        <p className="muted">No one has joined yet.</p>
      )}
      {seated.length > 0 && (
        <ol className="players-list" aria-label="Seat order">
          {seated.map(row)}
        </ol>
      )}
      {waiting.length > 0 && (
        <section className="players-waiting" aria-labelledby={`${hintId}-w`}>
          <h3 id={`${hintId}-w`}>No seat yet</h3>
          <ul className="players-list">{waiting.map(row)}</ul>
        </section>
      )}
      {order?.error && (
        <p className="error" role="alert">
          {order.error}
        </p>
      )}
      <output className="sr-only">{order?.status}</output>
    </div>
  );
}
