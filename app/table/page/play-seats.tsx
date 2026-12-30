'use client';
import { useState } from 'react';
import { CurseNote } from '@/components/curse-warning';
import { PlayerAvatar } from '@/components/player-avatar';
import { RoleIcon } from '@/components/role-icon';
import { role } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { type TableContext } from './display.tsx';
import { ActionLabel } from '@/components/action-label';
import { controlValues } from './pending.ts';
import {
  SEAT_FILTERS,
  seatControl,
  vigilFinder,
  type SeatFilter,
} from './seat-form.ts';

type Player = GameView['players'][number];

/** Alive or Dead: the word after a glowing dot, the same type for both. */
export function LifeState({ alive }: { alive: boolean }) {
  return (
    <span className="life-state" data-dead={alive ? undefined : ''}>
      <span className="life-dot" aria-hidden="true" />
      {alive ? 'Alive' : 'Dead'}
    </span>
  );
}

/** Every status of a seat, wrapping inside its cell; none is hidden. */
function SeatStatuses({ game, player }: { game: GameView; player: Player }) {
  const statuses = player.statuses ?? [];
  return (
    <span className="seat-statuses">
      {statuses.length ? (
        statuses.map((s) => (
          <span
            key={s.label}
            className="status-chip"
            data-curse={s.curse ? '' : undefined}
          >
            {s.label}
          </span>
        ))
      ) : (
        <span className="muted">None</span>
      )}
      <CurseNote
        warnings={game.curseWarnings}
        curse={player.curse}
        role={player.role}
      />
      {player.notes && <span className="seat-notes">{player.notes}</span>}
    </span>
  );
}

/** The role, with the Drunk's shown Villager; never the team, so its icon is
 * neutral. */
function SeatRole({ player }: { player: Player }) {
  return (
    <span className="seat-role">
      <RoleIcon role={player.role ?? ''} />
      <span className="seat-role-name">
        {role(player.role ?? '')?.name || 'No character'}
        {player.role === 'drunk' && (
          <small> · shown {role(player.shown ?? '')?.name || '—'}</small>
        )}
      </span>
    </span>
  );
}

/**
 * The Storyteller's Seats tab during a game: everyone in seat order with
 * their role, life, every status and, with the Night Rite on, their vigil,
 * under a filter with counts. On a phone a row opens the player's sheet; on
 * a computer it is a table with Message and Edit at the end of each row.
 * Storyteller only: it reads roles and statuses.
 */
export function StorytellerSeats({
  game,
  open,
  actionPending,
  socket,
  compact,
  setChatPlayer,
  setActiveTab,
}: Pick<
  TableContext,
  | 'game'
  | 'open'
  | 'actionPending'
  | 'socket'
  | 'compact'
  | 'setChatPlayer'
  | 'setActiveTab'
>) {
  const [filter, setFilter] = useState<SeatFilter>('all');
  const chosen = SEAT_FILTERS.find((f) => f.id === filter)!;
  const listed = game.players.filter(chosen.has);
  const vigilOf = vigilFinder(game, true);
  const openSheet = (id: string) => {
    const edit = seatControl(game, id);
    if (edit) open(edit);
  };
  return (
    <div className="play-seats">
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- A named group of buttons, not form fields. */}
      <div className="tab-row" role="group" aria-label="Show players">
        {SEAT_FILTERS.map((f) => (
          <button
            type="button"
            key={f.id}
            aria-pressed={filter === f.id}
            aria-label={
              'spoken' in f
                ? `${f.spoken} ${game.players.filter(f.has).length}`
                : undefined
            }
            onClick={() => setFilter(f.id)}
          >
            {f.label}{' '}
            <span className="figure">{game.players.filter(f.has).length}</span>
          </button>
        ))}
      </div>
      {!listed.length ? (
        <p className="muted play-seats-none">
          {filter === 'dead' ? 'Nobody is dead.' : 'Nobody has a status.'}
        </p>
      ) : compact ? (
        <ul className="seat-list" aria-label="Seats">
          {listed.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="panel seat-item"
                aria-haspopup="dialog"
                onClick={() => openSheet(p.id)}
              >
                <span className="seat-number">{p.seat}</span>
                <PlayerAvatar
                  avatar={p.avatar}
                  backdrop={p.backdrop}
                  id={p.id}
                  dead={!p.alive}
                />
                <span className="seat-item-main">
                  <strong className="seat-item-name">{p.name}</strong>
                  <SeatRole player={p} />
                </span>
                <span className="seat-item-end">
                  <LifeState alive={p.alive} />
                  {vigilOf?.(p.id) && <small>{vigilOf(p.id)}</small>}
                </span>
                {(!!p.statuses?.length || p.notes) && (
                  <SeatStatuses game={game} player={p} />
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <section className="panel seat-table-panel">
          <table className="play-seats-table" aria-label="Seats">
            <colgroup>
              <col className="seat-col-seat" />
              <col className="seat-col-player" />
              <col className="seat-col-role" />
              <col className="seat-col-life" />
              <col className="seat-col-status" />
              {vigilOf && <col className="seat-col-vigil" />}
              <col className="seat-col-actions" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Seat</th>
                <th scope="col">Player</th>
                <th scope="col">Role</th>
                <th scope="col">Life</th>
                <th scope="col">Status</th>
                {vigilOf && <th scope="col">Vigil</th>}
                <th scope="col" aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {listed.map((p) => (
                <tr key={p.id}>
                  <td className="seat-number">{p.seat}</td>
                  <td>
                    <span className="seat-player">
                      <PlayerAvatar
                        avatar={p.avatar}
                        backdrop={p.backdrop}
                        id={p.id}
                        dead={!p.alive}
                      />
                      <strong>{p.name}</strong>
                    </span>
                  </td>
                  <td>
                    <SeatRole player={p} />
                  </td>
                  <td>
                    <LifeState alive={p.alive} />
                  </td>
                  <td>
                    <SeatStatuses game={game} player={p} />
                  </td>
                  {vigilOf && <td>{vigilOf(p.id)}</td>}
                  <td>
                    <SeatActions
                      player={p}
                      message={() => {
                        setChatPlayer(p.id);
                        setActiveTab('messages');
                      }}
                      edit={() => openSheet(p.id)}
                      {...{ game, actionPending, socket }}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

/** What a computer's row ends with. */
function SeatActions({
  game,
  player,
  message,
  edit,
  actionPending,
  socket,
}: Pick<TableContext, 'game' | 'actionPending' | 'socket'> & {
  player: Player;
  message: () => void;
  edit: () => void;
}) {
  const control = seatControl(game, player.id);
  const pending = control
    ? actionPending('edit', controlValues(control))
    : 'blocked';
  return (
    <span className="seat-row-actions">
      <button
        type="button"
        className="row-action"
        aria-label={`Message ${player.name}`}
        onClick={message}
      >
        Message
      </button>
      {control && (
        <button
          type="button"
          className={
            'row-action' + (pending === 'sending' ? ' action-pending' : '')
          }
          aria-label={control.title}
          aria-haspopup="dialog"
          aria-busy={pending === 'sending' || undefined}
          disabled={!socket.connected || pending !== 'idle'}
          onClick={edit}
        >
          <ActionLabel state={pending}>Edit</ActionLabel>
        </button>
      )}
    </span>
  );
}
