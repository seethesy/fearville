'use client';
// "Randomize" in the Storyteller's Roles step: saves a random legal role set
// (roles and the curses to place) for the table's script, version and
// counts. It never places a role on a seat or a curse on a player; the
// server's role set command validates the set. Self-contained (it takes the
// game view and posts table actions).
import { useState } from 'react';
import { Dices } from 'lucide-react';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import { randomRoleSet } from '@/lib/game/random-role-set';
import type { GameView } from '@/lib/game/view';

export function RandomizeRoles({
  game,
  refresh,
}: {
  game: GameView;
  refresh: () => Promise<void>;
}) {
  const actionFetch = useTableActions();
  const online = useTableOnline();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  if (!game.host || game.phase !== 'lobby') return null;
  const counts = game.roleDistribution;
  async function randomize() {
    const set =
      counts &&
      randomRoleSet({
        script: game.script,
        players: game.players.length,
        counts,
        cursed: game.cursedCount,
      });
    if (!set) {
      setError('No role set fits this table. Check the role distribution.');
      return;
    }
    setPending(true);
    setError('');
    try {
      const r = await actionFetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'setRoleSet',
          ...set,
          version: game.version,
          // Like a control, it belongs to this phase, not to one table
          // revision: a new draw replaces the whole set.
          phaseToken: `${game.day}:${game.night}:${game.phase}`,
        }),
      });
      const d = (await r.json()) as { error?: string };
      if (!r.ok) throw Error(d.error || 'Could not save the role set.');
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Try again.');
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="roles-pick roles-pick-random">
      <button
        type="button"
        className={
          'secondary roles-randomize' + (pending ? ' action-pending' : '')
        }
        aria-label="Randomize"
        aria-busy={pending || undefined}
        disabled={!counts || !online || pending}
        onClick={() => void randomize()}
      >
        <Dices aria-hidden="true" />
        <span>Randomize</span>
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
