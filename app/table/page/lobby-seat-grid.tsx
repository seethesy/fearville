'use client';
// Every seat in the lobby with its character, for the Storyteller's Seats
// step: choose a seat's character, drop a tray character on it, or tap a
// tray character and then Assign on the seat.
import { BubblePicker } from '@/components/bubble-picker';
import { RoleIcon } from '@/components/role-icon';
import { PlayerAvatar } from '@/components/player-avatar';
import { role, curseDef, scriptRoles, type Option } from '@/lib/game/types';
import { PendingLabel, type TableContext } from './display.tsx';

export function LobbySeatGrid({
  game,
  button,
  selectedRole,
  dropSeat,
  setDropSeat,
  assignSeatRole,
  actionPending,
  socket,
  setChatPlayer,
  setActiveTab,
}: Pick<
  TableContext,
  | 'game'
  | 'button'
  | 'selectedRole'
  | 'dropSeat'
  | 'setDropSeat'
  | 'assignSeatRole'
  | 'actionPending'
  | 'socket'
  | 'setChatPlayer'
  | 'setActiveTab'
>) {
  // The server sends each seat's role options with their notes.
  const seatRoleOptions = (player: string): Option[] =>
    game.controls
      .find((c) => c.action === 'assignRole' && c.fields[0]?.value === player)
      ?.fields.find((f) => f.key === 'role')?.options ??
    scriptRoles(game.script).map((r) => ({ value: r.id, label: r.name }));
  return (
    <div className="seat-grid">
      {game.players.map((p) => {
        // Each seat's character assignment is pending on its own.
        const assigning = actionPending('assignRole', { player: p.id });
        const edit = game.controls.find(
          (c) => c.action === 'edit' && c.fields[0].value === p.id,
        );
        return (
          <section
            className={`panel seat-card${dropSeat === p.id ? ' role-drop-target' : ''}`}
            key={p.id}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              setDropSeat(p.id);
            }}
            onDragLeave={() => setDropSeat('')}
            onDrop={(event) => {
              event.preventDefault();
              setDropSeat('');
              void assignSeatRole(
                p.id,
                event.dataTransfer.getData('text/plain'),
              );
            }}
          >
            <PlayerAvatar avatar={p.avatar} id={p.id} dead={!p.alive} />
            <h2>
              {p.name}
              {p.departed ? ' · Left table' : ''}
            </h2>
            <p className="seat-status">
              Seat {p.seat.toString().padStart(2, '0')} ·{' '}
              {p.alive ? 'Alive' : 'Dead'}
            </p>
            <p className="role-name">
              <RoleIcon role={p.role ?? ''} /> (
              {role(p.role ?? '')?.name || 'Assign a character'})
              {p.role === 'drunk' && (
                <small>Shown {role(p.shown ?? '')?.name || '—'}</small>
              )}
              {p.curse && (
                <small>
                  {' '}
                  · {curseDef(p.curse)?.name} curse
                  {p.curse === 'fractured' && p.fractured
                    ? ` (also ${role(p.fractured)?.name})`
                    : ''}
                </small>
              )}
            </p>
            <div className="seat-role-assignment">
              {/* The role popover, grouped by team. A role in play stays
                  choosable and says whose it is (choosing it swaps them). */}
              <BubblePicker
                label="Assign character"
                triggerLabel={`Assign character to ${p.name}`}
                kind="role"
                options={seatRoleOptions(p.id)}
                value={p.role ?? ''}
                onChange={(v) => {
                  if (v !== p.role) void assignSeatRole(p.id, v);
                }}
                players={game.players}
                script={game.script}
                storyteller
                disabled={assigning !== 'idle' || !socket.connected}
              />
              {selectedRole && (
                <button
                  type="button"
                  className={
                    'secondary' +
                    (assigning === 'sending' ? ' action-pending' : '')
                  }
                  aria-busy={assigning === 'sending' || undefined}
                  disabled={assigning !== 'idle' || !socket.connected}
                  onClick={() => void assignSeatRole(p.id, selectedRole)}
                >
                  {assigning === 'sending' ? (
                    <PendingLabel />
                  ) : (
                    <>Assign {role(selectedRole)?.name}</>
                  )}
                </button>
              )}
            </div>
            {p.notes && <p>{p.notes}</p>}
            <button
              className="secondary"
              onClick={() => {
                setChatPlayer(p.id);
                setActiveTab('messages');
              }}
            >
              Open conversation
            </button>
            {edit && button(edit)}
          </section>
        );
      })}
    </div>
  );
}
