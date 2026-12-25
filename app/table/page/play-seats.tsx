'use client';
import { useId, useState } from 'react';
import { ChevronDown, MessageSquare, Pencil } from 'lucide-react';
import { PlayerAvatar } from '@/components/player-avatar';
import { RoleIcon } from '@/components/role-icon';
import { role, type Control } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { vigilNames } from '@/lib/rite/types';
import { type TableContext } from './display.tsx';
import { ActionLabel } from '@/components/action-label';
import { useExpand } from '@/hooks/use-tap';
import { controlValues } from './pending.ts';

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
function SeatStatuses({ player }: { player: Player }) {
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
 * The Storyteller's Seats tab during a game: one row per player with their
 * seat, role, life, every status and, with the Night Rite on, their vigil,
 * then Message and Edit. On a PC it is a table; on a phone each row opens to
 * show its actions. Storyteller only: it reads roles and statuses.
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
  const [expanded, setExpanded] = useState('');
  const row = useExpand(expanded);
  const ids = useId();
  const rite = game.rite?.host && game.rite.enabled ? game.rite : null;
  // Running vigils once the Rite opens, the planned ones before.
  const vigils = rite ? (rite.squads.length ? rite.squads : rite.plans) : [];
  const names = vigilNames(vigils, true);
  const vigilOf = (id: string) => {
    const i = vigils.findIndex((v) => v.members.includes(id));
    return i < 0 ? '' : names[i];
  };
  const editOf = (id: string) =>
    game.controls.find(
      (c) => c.action === 'edit' && c.fields[0]?.value === id,
    ) as Control | undefined;

  const actions = (p: Player, long: boolean) => {
    const edit = editOf(p.id);
    const pending = edit
      ? actionPending('edit', controlValues(edit))
      : 'blocked';
    return (
      <>
        <button
          type="button"
          className="row-action"
          aria-label={`Message ${p.name}`}
          onClick={() => {
            setChatPlayer(p.id);
            setActiveTab('messages');
          }}
        >
          {long && <MessageSquare aria-hidden="true" />}
          Message
        </button>
        {edit && (
          <button
            type="button"
            className={
              'row-action' + (pending === 'sending' ? ' action-pending' : '')
            }
            aria-label={edit.title}
            aria-busy={pending === 'sending' || undefined}
            disabled={!socket.connected || pending !== 'idle'}
            onClick={() => open(edit)}
          >
            <ActionLabel state={pending}>
              {long && <Pencil aria-hidden="true" />}
              {long ? 'Edit seat' : 'Edit'}
            </ActionLabel>
          </button>
        )}
      </>
    );
  };

  if (compact)
    return (
      <section className="panel seat-list-panel" aria-label="Seats">
        <ul className="seat-list">
          {game.players.map((p) => {
            const isOpen = expanded === p.id;
            const vigil = vigilOf(p.id);
            const panel = `${ids}-${p.id}`;
            return (
              <li key={p.id} className="seat-item">
                <button
                  type="button"
                  className="seat-item-head"
                  aria-expanded={isOpen}
                  aria-controls={panel}
                  onClick={() => setExpanded(isOpen ? '' : p.id)}
                >
                  <span className="seat-number">{p.seat}</span>
                  <PlayerAvatar avatar={p.avatar} id={p.id} dead={!p.alive} />
                  <span className="seat-item-main">
                    <strong className="seat-item-name">{p.name}</strong>
                    <span className="seat-item-role">
                      <SeatRole player={p} />
                      {vigil && <span className="muted">· {vigil}</span>}
                    </span>
                    {(p.statuses?.length || p.notes) && (
                      <SeatStatuses player={p} />
                    )}
                  </span>
                  <LifeState alive={p.alive} />
                  <ChevronDown
                    className="seat-item-chevron"
                    aria-hidden="true"
                  />
                </button>
                {row.shown === p.id && (
                  <div
                    className={
                      'seat-item-actions tap-expand' +
                      (row.closing ? ' is-closing' : '')
                    }
                    id={panel}
                    inert={row.closing || undefined}
                  >
                    {actions(p, true)}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    );

  return (
    <section className="panel seat-table-panel">
      <table className="seat-table" aria-label="Seats">
        <colgroup>
          <col className="seat-col-seat" />
          <col className="seat-col-player" />
          <col className="seat-col-role" />
          <col className="seat-col-life" />
          <col className="seat-col-status" />
          {rite && <col className="seat-col-vigil" />}
          <col className="seat-col-actions" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Seat</th>
            <th scope="col">Player</th>
            <th scope="col">Role</th>
            <th scope="col">Life</th>
            <th scope="col">Status</th>
            {rite && <th scope="col">Vigil</th>}
            <th scope="col" aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {game.players.map((p) => (
            <tr key={p.id}>
              <td className="seat-number">{String(p.seat).padStart(2, '0')}</td>
              <td>
                <span className="seat-player">
                  <PlayerAvatar avatar={p.avatar} id={p.id} dead={!p.alive} />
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
                <SeatStatuses player={p} />
              </td>
              {rite && <td>{vigilOf(p.id)}</td>}
              <td>
                <span className="seat-row-actions">{actions(p, false)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
