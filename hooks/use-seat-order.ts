'use client';
// Changing the lobby's seat order (the Storyteller): one player takes
// another seat and the others shift (`moveSeat`). The Lobby tab's ring and
// list and the Seats step's rows all move players through this.
import { useEffect, useRef, useState } from 'react';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import { seatOrder } from '@/lib/game/seat-order';
import type { GameView } from '@/lib/game/view';

export function useSeatOrder({
  game,
  refresh,
}: {
  game: GameView;
  refresh: () => Promise<void>;
}) {
  const actionFetch = useTableActions();
  const online = useTableOnline();
  const control = game.controls.find((c) => c.action === 'moveSeat');
  const { seated, waiting } = seatOrder(
    game.players.filter((p) => !p.departed),
  );
  // The player tapped first; the next seat tapped is where they go.
  const [pick, setPick] = useState('');
  // The player whose move waits for its answer.
  const [moving, setMoving] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const refocus = useRef('');
  const busy = !!moving || !online;
  // A pick lapses when its player leaves the lobby.
  const picked = [...seated, ...waiting].find((p) => p.id === pick);

  // A moved player's button may be put back elsewhere on the page, which
  // drops focus: keep it on them, so the arrow keys can move them again.
  useEffect(() => {
    const key = refocus.current;
    if (!key) return;
    document
      .querySelector<HTMLElement>(`[data-seat-handle="${key}"]`)
      ?.focus({ preventScroll: true });
    if (!moving) refocus.current = '';
  }, [game, moving]);

  /** `from` is the `data-seat-handle` that keeps focus, if a key moved it. */
  async function move(player: string, seat: number, from = '') {
    if (!control || busy) return;
    setPick('');
    setMoving(player);
    setError('');
    refocus.current = from;
    try {
      const response = await actionFetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'moveSeat',
          player,
          seat,
          version: game.version,
          phaseToken: control.fields.find((f) => f.key === 'phaseToken')?.value,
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

  /** The seat of a player, or the first free one after `seat`. */
  const seatAt = (player: string, seat: number) => {
    const at = seated.findIndex((p) => p.seat === seat);
    return at >= 0
      ? at + 1
      : seated.filter((p) => p.id !== player && p.seat < seat).length + 1;
  };

  return {
    /** In seat order, then those with no seat yet. */
    seated,
    waiting,
    /** The seats can change here and now. */
    able: !!control,
    busy,
    moving,
    picked,
    /** Holds a player for the next seat tapped; '' lets go. */
    pick: setPick,
    move,
    /** Puts a player in the seat of another. */
    moveOnto: (player: string, onto: string) => {
      const at = seated.findIndex((p) => p.id === onto);
      if (at >= 0 && player !== onto) void move(player, at + 1);
    },
    /** Puts a player in a numbered seat, taken or free. */
    moveTo: (player: string, seat: number) =>
      void move(player, seatAt(player, seat)),
    /** An arrow key: one seat on or back. */
    step: (player: string, by: 1 | -1, from: string) => {
      const seat = seated.findIndex((p) => p.id === player) + 1 + by;
      if (seat > 0 && seat <= seated.length && seat !== by)
        void move(player, seat, from);
    },
    status,
    error,
  };
}
export type SeatOrder = ReturnType<typeof useSeatOrder>;
