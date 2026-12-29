'use client';
/* oxlint-disable next/no-img-element -- Local drawn art. */
import type { ComponentProps, CSSProperties, ReactNode } from 'react';
import { PlayerAvatar } from '@/components/player-avatar';
import { NAMED_SEATS, seatRing } from './ring.ts';

export type RingSeat = {
  /** The number everyone at the table knows this seat by. */
  seat: number;
  /** Who sits there; none for an empty seat. */
  player?: {
    id: string;
    name: string;
    avatar?: string;
    backdrop?: string;
    dead?: boolean;
  };
  /** The viewer's own seat: lit. */
  mine?: boolean;
  /** Something over the picture, such as the Doomed plank. */
  mark?: ReactNode;
  /** Said after the name, for what the mark shows ("voted Yes"). */
  note?: string;
  /** A tap on this seat is on its way. */
  pending?: boolean;
};

/** More for a seat's button: handlers, states and `data-` names. */
export type RingSeatProps = Omit<
  ComponentProps<'button'>,
  'type' | 'className' | 'onClick' | 'children'
> & { [data: `data-${string}`]: string | true | undefined };

/** What a screen reader says for a seat. */
function seatName({ seat, player, mine, note }: RingSeat) {
  return [
    `Seat ${seat}`,
    player?.name ?? 'empty',
    mine && 'you',
    player?.dead && 'dead',
    note,
  ]
    .filter(Boolean)
    .join(', ');
}

/**
 * The table's seats around a middle, seat 1 at the front and then clockwise:
 * each player's picture with their name under it, a stump for an empty seat
 * and the viewer's own seat lit. A dead player's picture is gray and carries
 * the seat number; above twelve seats every picture does, and the names are
 * only spoken. Every seat is at least 44px, and
 * a tap calls `onSeat`; without it the ring is a picture of the table.
 * `seatProps` adds to a seat's button, for a ring whose seats can be dragged,
 * picked or moved with keys.
 */
export function SeatRing({
  label,
  seats,
  onSeat,
  seatProps,
  disabled = false,
  children,
}: {
  label: string;
  /** In seat order. */
  seats: RingSeat[];
  onSeat?: (seat: RingSeat) => void;
  seatProps?: (seat: RingSeat) => RingSeatProps;
  /** Taps wait, for example while the connection is lost. */
  disabled?: boolean;
  /** The middle of the ring. */
  children?: ReactNode;
}) {
  const ring = seatRing(seats.length);
  const named = seats.length <= NAMED_SEATS;
  return (
    <div
      className="seat-ring"
      style={
        {
          '--seat-width': `${ring.seat.width}px`,
          '--seat-height': `${ring.seat.height}px`,
          '--seat-picture': `${ring.picture}px`,
          height: ring.height,
        } as CSSProperties
      }
    >
      <ol aria-label={label}>
        {seats.map((seat, i) => {
          const { player, mine, mark } = seat;
          const inside = (
            <>
              <span className="ring-picture">
                {player ? (
                  <PlayerAvatar
                    id={player.id}
                    avatar={player.avatar}
                    backdrop={player.backdrop}
                    dead={player.dead}
                  />
                ) : (
                  <img src="/marks/stump.webp" alt="" draggable={false} />
                )}
                {(!named || !player || player.dead) && (
                  <span className="ring-number figure" aria-hidden="true">
                    {seat.seat}
                  </span>
                )}
                {mark}
              </span>
              {named && player && (
                <span className="ring-name" aria-hidden="true">
                  {mine ? 'You' : player.name}
                </span>
              )}
            </>
          );
          const spot = ring.spots[i];
          return (
            <li
              key={seat.seat}
              data-mine={mine || undefined}
              data-empty={!player || undefined}
              style={{ '--x': spot.x, '--y': spot.y } as CSSProperties}
            >
              {onSeat ? (
                <button
                  type="button"
                  className={
                    seat.pending ? 'ring-seat action-pending' : 'ring-seat'
                  }
                  aria-label={seatName(seat)}
                  aria-busy={seat.pending || undefined}
                  // Not `disabled`, which would drop the keyboard's place.
                  aria-disabled={disabled || undefined}
                  onClick={() => !disabled && onSeat(seat)}
                  {...seatProps?.(seat)}
                >
                  {inside}
                </button>
              ) : (
                <span className="ring-seat">
                  <span className="sr-only">{seatName(seat)}</span>
                  {inside}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {children && <div className="ring-middle">{children}</div>}
    </div>
  );
}
