'use client';
// The seats round the fire on the Storyteller's Lobby tab: the ring the
// players see. A tap opens a player's sheet; a drag, two taps (Move, then a
// seat) or the arrow keys give them another seat.
import { useState, type KeyboardEvent } from 'react';
import { PlayerAvatar } from '@/components/player-avatar';
import {
  SeatRing,
  type RingSeat,
  type RingSeatProps,
} from '@/components/table-marks/seat-ring';
import { isSeat, seatPlace, type SeatDrag } from '@/components/table-players';
import { Sheet } from '@/components/ui/sheet';
import type { SeatOrder } from '@/hooks/use-seat-order';
import { seatedText } from '@/lib/game/seat-order';
import type { GameView } from '@/lib/game/view';
import { lobbySeats } from './lobby-seats.ts';

type Player = GameView['players'][number];

/** The `data-drop` name of an empty seat; a player's is `seatPlace`. */
const emptyPlace = (seat: number) => 'seat:' + seat;

/** Whether a player can be let go over a place of the lobby. */
export function mayLand(game: GameView, player: string, place: string) {
  if (place.startsWith('seat:')) return true;
  return game.players.some(
    (p) => p.seat > 0 && p.id !== player && seatPlace(p.id) === place,
  );
}
/** Puts a player where they were let go: another's seat, or an empty one. */
export function landOnSeat(order: SeatOrder, player: string, place: string) {
  if (place.startsWith('seat:'))
    order.moveTo(player, Number(place.slice('seat:'.length)));
  else order.moveOnto(player, place.slice(seatPlace('').length));
}

const STEPS: Record<string, 1 | -1> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

export function HostRing({
  game,
  order,
  drag,
  onRemove,
}: {
  game: GameView;
  order: SeatOrder;
  drag: SeatDrag;
  onRemove: (p: Player) => void;
}) {
  const [shown, setShown] = useState('');
  const player = game.players.find((p) => p.id === shown);
  const { count, seated } = lobbySeats(game.players);
  const { picked } = order;
  const seats = Array.from({ length: count }, (_, i): RingSeat => {
    const at = seated.find((p) => p.seat === i + 1);
    return {
      seat: i + 1,
      player: at && {
        id: at.id,
        name: at.name,
        avatar: at.avatar,
        backdrop: at.backdrop,
      },
    };
  });

  function seatProps({ seat, player: at }: RingSeat): RingSeatProps {
    const place = at ? seatPlace(at.id) : emptyPlace(seat);
    const lit = {
      'data-drop': place,
      'data-over': drag.over === place || undefined,
      'data-open': (!!picked && picked.id !== at?.id) || undefined,
    } as const;
    if (!at) return { ...lit, disabled: !picked || order.busy };
    return {
      ...lit,
      ...drag.source({ kind: 'seat', id: at.id }),
      'data-seat-handle': 'ring:' + at.id,
      'data-lifted':
        (isSeat(drag.dragging) && drag.dragging.id === at.id) || undefined,
      'aria-pressed': picked ? picked.id === at.id : undefined,
      'aria-label': picked
        ? picked.id === at.id
          ? `Keep ${at.name} in seat ${seat}`
          : `Move ${picked.name} to seat ${seat}`
        : `Seat ${seat}, ${at.name}`,
      'aria-busy': order.moving === at.id || undefined,
      onKeyDown: (event: KeyboardEvent) => {
        const by = STEPS[event.key];
        if (!by) return;
        event.preventDefault();
        order.step(at.id, by, 'ring:' + at.id);
      },
    };
  }

  return (
    <>
      <SeatRing
        label="Seats round the fire"
        seats={seats}
        seatProps={seatProps}
        onSeat={({ seat, player: at }) => {
          if (!picked) setShown(at?.id ?? '');
          else if (picked.id === at?.id) order.pick('');
          else order.moveTo(picked.id, seat);
        }}
      >
        <p className="lobby-say" aria-live="polite">
          {picked
            ? `Tap a new seat for ${picked.name}`
            : seatedText(game.players)}
        </p>
        {picked && (
          <button
            type="button"
            className="secondary button-small"
            onClick={() => order.pick('')}
          >
            Cancel
          </button>
        )}
      </SeatRing>
      <Sheet
        open={!!player}
        onOpenChange={(open) => {
          if (!open) setShown('');
        }}
        title={player?.name}
        lead={
          player && (
            <PlayerAvatar
              avatar={player.avatar}
              backdrop={player.backdrop}
              id={player.id}
            />
          )
        }
        footer={
          player && (
            <>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  setShown('');
                  onRemove(player);
                }}
              >
                Remove
              </button>
              {order.able && (
                <button
                  type="button"
                  className="secondary"
                  disabled={order.busy}
                  onClick={() => {
                    setShown('');
                    order.pick(player.id);
                  }}
                >
                  Move
                </button>
              )}
            </>
          )
        }
      >
        <p>{player?.seat ? `Seat ${player.seat}` : 'No seat yet'}</p>
      </Sheet>
    </>
  );
}
