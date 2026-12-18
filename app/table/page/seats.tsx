'use client';
import { PlayerNotes } from '@/components/player-notes';
import { RolePicker } from '@/components/role-picker';
import { BubblePicker } from '@/components/bubble-picker';
import { RoleAssignmentPalette } from '@/components/role-assignment-palette';
import { RoleIcon } from '@/components/role-icon';
import { PlayerAvatar } from '@/components/player-avatar';
import { role, curseDef, scriptRoles, type Option } from '@/lib/game/types';
import { TabsContent } from '@/components/ui/tabs';
import { TableMembership } from '@/components/table-membership';
import { PendingLabel, type TableContext } from './display.tsx';
import { useRemoteSwitches } from '@/components/remote-switches';
import { publicEnabled } from '@/lib/flags/catalog';
import { StorytellerSeats } from './play-seats.tsx';
import { NightRite } from '@/components/rite/night-rite';
export function TableSeats({
  game,
  refresh,
  button,
  roleError,
  selectedRole,
  setSelectedRole,
  dropSeat,
  setDropSeat,
  assignSeatRole,
  actionPending,
  socket,
  setChatPlayer,
  setActiveTab,
  open,
  compact,
}: Pick<
  TableContext,
  | 'game'
  | 'refresh'
  | 'button'
  | 'roleError'
  | 'selectedRole'
  | 'setSelectedRole'
  | 'dropSeat'
  | 'setDropSeat'
  | 'assignSeatRole'
  | 'actionPending'
  | 'socket'
  | 'setChatPlayer'
  | 'setActiveTab'
  | 'open'
  | 'compact'
>) {
  // Switched-off scripts leave the picker (the server refuses them).
  const switches = useRemoteSwitches();
  // The server sends each seat's role options with their notes.
  const seatRoleOptions = (player: string): Option[] =>
    game.controls
      .find((c) => c.action === 'assignRole' && c.fields[0]?.value === player)
      ?.fields.find((f) => f.key === 'role')?.options ??
    scriptRoles(game.script).map((r) => ({ value: r.id, label: r.name }));
  return (
    <TabsContent value="seats" keepMounted>
      {!game.host && (
        <>
          {game.phase !== 'lobby' && (
            <div data-tutorial="notes-panel">
              <PlayerNotes
                key={'notes:' + game.code + game.me + game.gameStartedAt}
                game={game}
              />
            </div>
          )}
        </>
      )}
      {game.host && game.phase !== 'lobby' && (
        <StorytellerSeats
          {...{
            game,
            open,
            actionPending,
            socket,
            compact,
            setChatPlayer,
            setActiveTab,
          }}
        />
      )}
      {game.host && game.phase === 'lobby' && (
        <>
          {game.phase === 'lobby' && (
            <TableMembership
              key={`host-membership:${game.code}`}
              game={game}
              refresh={refresh}
            />
          )}
          {game.phase === 'lobby' && (
            <section className="panel" data-tutorial="host-setup">
              <h2>{game.scriptName}</h2>
              {game.controls
                .filter((c) => c.action === 'setScript')
                .map((c) =>
                  button({
                    ...c,
                    fields: c.fields?.map((f) =>
                      f.key === 'script' && f.options
                        ? {
                            ...f,
                            options: f.options.filter(
                              (o) =>
                                o.value === f.value ||
                                publicEnabled(switches, 'script.' + o.value),
                            ),
                          }
                        : f,
                    ),
                  }),
                )}
              <h3>Role distribution</h3>
              <p className="muted">
                {game.customRoleDistribution
                  ? 'Custom counts are visible to everyone at the table.'
                  : 'Standard counts are visible to everyone at the table.'}
              </p>
              <div className="actions">
                {game.controls
                  .filter((c) =>
                    ['setRoleDistribution', 'resetRoleDistribution'].includes(
                      c.action,
                    ),
                  )
                  .map((c) => button(c))}
              </div>
            </section>
          )}
          {game.host && game.phase === 'lobby' && (
            <RolePicker
              key={`${game.script}:${game.players.map((p) => p.role).join(',')}:${game.roleSet ? game.roleSet.roles.join(',') + '|' + game.roleSet.curses.join(',') : ''}`}
              game={game}
              refresh={refresh}
            />
          )}

          {game.host && game.phase === 'lobby' && (
            <section className="panel" data-tutorial="host-assign">
              <h2>Assign the town’s characters.</h2>
              <p className="muted">
                {game.script === 'holyMoonStars'
                  ? 'Edit each seat to choose its character manually, or start with a random setup and adjust it. Roles are revealed only when you begin the game.'
                  : 'Place each role of the role set on a seat, or press Shuffle onto seats and adjust any seat. Roles are revealed only when you begin the game.'}
              </p>
              <div className="actions">
                {game.controls
                  .filter((c) =>
                    ['randomAssign', 'shuffleRoles'].includes(c.action),
                  )
                  .map((c) => button(c, true))}
                {game.controls
                  .filter((c) => c.action === 'configure')
                  .map((c) => button(c))}
              </div>
            </section>
          )}
          {game.phase === 'lobby' && roleError && (
            <p className="error" role="alert">
              {roleError}
            </p>
          )}
          <div
            className={game.phase === 'lobby' ? 'role-assignment-layout' : ''}
          >
            {game.phase === 'lobby' && (
              <RoleAssignmentPalette
                game={game}
                selected={selectedRole}
                onSelect={setSelectedRole}
              />
            )}
            <div className="seat-grid">
              {game.players.map((p) => {
                // Each seat's character assignment is pending on its own.
                const assigning = actionPending('assignRole', { player: p.id });
                return (
                  <section
                    className={`panel seat-card${dropSeat === p.id ? ' role-drop-target' : ''}`}
                    key={p.id}
                    onDragOver={(event) => {
                      if (game.phase !== 'lobby') return;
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
                    {game.host && (
                      <p className="role-name">
                        <RoleIcon role={p.role ?? ''} /> (
                        {role(p.role ?? '')?.name || 'Assign a character'})
                        {p.role === 'drunk' && (
                          <small>
                            Shown {role(p.shown ?? '')?.name || '—'}
                          </small>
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
                    )}
                    {(!p.alive || p.nominated || p.hasNominated) && (
                      <p className="muted">
                        {[
                          !p.alive &&
                            (p.ghost
                              ? 'Dead vote available'
                              : 'Dead vote spent'),
                          p.nominated && 'Nominated today',
                          p.hasNominated && 'Nomination used',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                    {game.host && (
                      <>
                        {game.phase === 'lobby' && (
                          <div className="seat-role-assignment">
                            {/* The role popover, grouped by team.
                                A role in play stays choosable and says whose
                                it is (choosing it swaps them). */}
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
                              disabled={
                                assigning !== 'idle' || !socket.connected
                              }
                            />
                            {selectedRole && (
                              <button
                                type="button"
                                className={
                                  'secondary' +
                                  (assigning === 'sending'
                                    ? ' action-pending'
                                    : '')
                                }
                                aria-busy={assigning === 'sending' || undefined}
                                disabled={
                                  assigning !== 'idle' || !socket.connected
                                }
                                onClick={() =>
                                  void assignSeatRole(p.id, selectedRole)
                                }
                              >
                                {assigning === 'sending' ? (
                                  <PendingLabel />
                                ) : (
                                  <>Assign {role(selectedRole)?.name}</>
                                )}
                              </button>
                            )}
                          </div>
                        )}
                        <p className="tags">
                          {p.feared || p.poisoned ? 'FEARED ' : ''}
                          {p.protected ? 'PROTECTED ' : ''}
                          {p.used ? 'ABILITY USED' : ''}
                        </p>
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
                        {button(
                          game.controls.find(
                            (c) =>
                              c.action === 'edit' && c.fields[0].value === p.id,
                          )!,
                        )}
                      </>
                    )}
                  </section>
                );
              })}
            </div>
          </div>
          {/* The Night Rite's setup: Controls' Night Rite row opens here. */}
          <NightRite
            key={`${game.code}:${game.me}:setup`}
            game={game}
            mode="setup"
          />
        </>
      )}
    </TabsContent>
  );
}
