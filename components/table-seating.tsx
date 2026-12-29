'use client';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import { useState, type CSSProperties } from 'react';
import { PlayerAvatar } from './player-avatar';
import { SeatChartZoom } from './seat-chart-zoom';
import type { GameView } from '@/lib/game/view';
import { playSound } from '@/components/hub/sound';
import {
  claimTargetRoom,
  lobbyChartSize,
  lobbySeatPosition,
} from './table-seating-layout';

export function TableSeating({
  game,
  refresh,
}: {
  game: GameView;
  refresh: () => Promise<void>;
}) {
  const actionFetch = useTableActions();
  const online = useTableOnline();
  // The tapped seat button shows its pending state until the ack.
  const [sending, setSending] = useState<number | 'leave' | null>(null);
  const busy = sending !== null || !online;
  const [error, setError] = useState('');
  const me = game.players.find((p) => p.id === game.me);
  const count = Math.max(
    5,
    game.players.length,
    ...game.players.map((p) => p.seat),
  );
  const chartSize = lobbyChartSize(count);
  async function act(action: string, seat?: number) {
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
          ...(game.sandboxHost && !game.host ? { pov: game.me } : {}),
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok)
        throw Error(data.error || 'Unable to update your seat.');
      playSound(action === 'claimSeat' ? 'seat.claim' : 'ui.tap');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Try again.');
    } finally {
      await refresh();
      setSending(null);
    }
  }
  return (
    <section className="panel seating-panel">
      <h2>The table</h2>
      <p className="muted">
        {game.host
          ? 'Players choose their own seats.'
          : me?.seat
            ? 'Your seat is saved. Leave it to choose another.'
            : 'Choose an open seat to join the circle.'}
      </p>
      <SeatChartZoom width={chartSize} height={chartSize}>
        <div
          className="seat-circle lobby-circle"
          style={
            {
              width: chartSize,
              height: chartSize,
              minWidth: chartSize,
              '--claim-room': `${claimTargetRoom(count)}px`,
            } as CSSProperties
          }
        >
          {!game.host && !!me?.seat && game.phase === 'lobby' && (
            <button
              className={
                'secondary leave-seat' +
                (sending === 'leave' ? ' action-pending' : '')
              }
              aria-busy={sending === 'leave' || undefined}
              disabled={busy}
              onClick={() => void act('leaveSeat')}
            >
              {sending === 'leave' ? 'Sending…' : 'Leave Seat'}
            </button>
          )}
          <div className="circle-center">
            Fearville
            <br />
            <small>{game.hostName} · Storyteller</small>
          </div>
          {Array.from({ length: count }, (_, i) => {
            const p = game.players.find((p) => p.seat === i + 1);
            const { left, top } = lobbySeatPosition(i, count);
            return (
              <div
                key={i}
                className="circle-seat lobby-seat"
                style={{ left: `${left}%`, top: `${top}%` }}
              >
                {p ? (
                  <>
                    <PlayerAvatar
                      avatar={p.avatar}
                      backdrop={p.backdrop}
                      id={p.id}
                      dead={!p.alive}
                    />
                    <strong>
                      {p.name}
                      {p.id === game.me ? ' · you' : ''}
                    </strong>
                  </>
                ) : (
                  <>
                    <div className="open-seat">
                      <button
                        disabled={
                          busy ||
                          game.host ||
                          !!me?.seat ||
                          game.phase !== 'lobby'
                        }
                        className={
                          sending === i + 1 ? 'action-pending' : undefined
                        }
                        aria-busy={sending === i + 1 || undefined}
                        aria-label={`Claim seat ${i + 1}`}
                        onClick={() => void act('claimSeat', i + 1)}
                      >
                        {sending === i + 1 ? '…' : 'Claim'}
                      </button>
                    </div>
                    <small>Seat {i + 1}</small>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </SeatChartZoom>
      {game.players.some((p) => !p.seat) && (
        <p className="muted">
          Choosing a seat:{' '}
          {game.players
            .filter((p) => !p.seat)
            .map((p) => p.name)
            .join(', ')}
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  );
}
