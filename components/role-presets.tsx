'use client';
// The Storyteller's role presets and role set, Horrors of Fearville only.
// `PresetPicker` is the Roles step's preset dropdown: the three presets for
// the version and seated count, each with its balance verdict (none for
// other counts). Choosing one sets the role set and the curses to place,
// never a seat. Self-contained: it takes the game view and posts table
// actions.
import { useState } from 'react';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import { presetsFor } from '@/lib/game/hof/presets';
import { teamStrength } from '@/lib/game/hof/strength';
import { isHorrorsScript } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { BubblePicker } from './bubble-picker';

const signed = (n: number) => (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(2);
const verdictOf = (
  game: GameView,
  roles: readonly string[],
  curses: readonly string[],
) =>
  teamStrength({
    roles: [...roles],
    curses: [...curses],
    script: game.script,
    players: game.players.length,
  });

export function PresetPicker({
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
  if (!game.host || game.phase !== 'lobby' || !isHorrorsScript(game.script))
    return null;
  const players = game.players.length;
  const presets = presetsFor(game.script, players);
  const set = game.roleSet;
  async function choose(id: string) {
    if (!id || id === set?.preset) return;
    setPending(true);
    setError('');
    try {
      const r = await actionFetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'choosePreset',
          preset: id,
          version: game.version,
        }),
      });
      const d = (await r.json()) as { error?: string };
      if (!r.ok) throw Error(d.error || 'Could not choose the preset.');
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Try again.');
      await refresh();
    } finally {
      setPending(false);
    }
  }
  const custom = game.customRoleDistribution
    ? 'Presets use the standard role distribution. Restore it to choose one.'
    : undefined;
  return (
    <div className="roles-pick roles-pick-preset">
      <BubblePicker
        label="Preset"
        dropdown
        options={presets.map((p) => {
          const verdict = verdictOf(game, p.roles, p.curses);
          return {
            value: p.id,
            label: p.name,
            ...(verdict?.verdict
              ? {
                  sub:
                    verdict.verdict +
                    (verdict.lean !== null ? ` (${signed(verdict.lean)})` : ''),
                }
              : {}),
            ...(custom ? { disabled: true, reason: custom } : {}),
          };
        })}
        value={set?.preset ?? ''}
        placeholder={
          !presets.length
            ? `None for ${players} players`
            : set
              ? 'Custom'
              : 'Choose…'
        }
        disabled={!presets.length || !online || pending}
        onChange={(id) => void choose(id)}
      />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
