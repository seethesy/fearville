'use client';
import { PlayerNotes } from '@/components/player-notes';
import { RoleIcon } from '@/components/role-icon';
import { PlayerAvatar } from '@/components/player-avatar';
import { role, curseDef } from '@/lib/game/types';
import { TabsContent } from '@/components/ui/tabs';
import { type TableContext } from './display.tsx';
// The Seats tab once the game starts (the Storyteller's lobby runs the
// Setup tab instead: ./setup-tab.tsx), and a player's Notes.
export function TableSeats({
  game,
  button,
  setChatPlayer,
  setActiveTab,
}: Pick<TableContext, 'game' | 'button' | 'setChatPlayer' | 'setActiveTab'>) {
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
      {game.host && (
        <div className="seat-grid">
          {game.players.map((p) => (
            <section className="panel seat-card" key={p.id}>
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
              {(!p.alive || p.nominated || p.hasNominated) && (
                <p className="muted">
                  {[
                    !p.alive &&
                      (p.ghost ? 'Dead vote available' : 'Dead vote spent'),
                    p.nominated && 'Nominated today',
                    p.hasNominated && 'Nomination used',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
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
                  (c) => c.action === 'edit' && c.fields[0].value === p.id,
                )!,
              )}
            </section>
          ))}
        </div>
      )}
    </TabsContent>
  );
}
