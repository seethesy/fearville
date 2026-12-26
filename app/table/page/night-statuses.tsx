'use client';
import { type TableContext } from './display.tsx';
import type { NightStep } from './night-form.ts';

/**
 * The acting player's states, each a switch that changes the game at once. A
 * Drunk's own state opens their seat instead, and a redirect asks where to.
 */
export function NightStatuses({
  step,
  game,
  open,
  submit,
  actionPending,
  socket,
}: { step: NightStep } & Pick<
  TableContext,
  'game' | 'open' | 'submit' | 'actionPending' | 'socket'
>) {
  if (!step.statuses.length) return null;
  const player = step.playerId;
  const hidden = (key: string, value: string | number | boolean) => ({
    key,
    label: '',
    type: 'hidden' as const,
    value,
  });
  const press = (status: NightStep['statuses'][number]) => {
    if ('locked' in status && status.locked) {
      const edit = game.controls.find(
        (c) => c.action === 'edit' && c.fields[0]?.value === player,
      );
      if (edit) open(edit);
      return;
    }
    if (status.key === 'redirected' && !status.active) {
      const others = game.players.filter((p) => p.id !== player);
      open({
        action: 'setPlayerStatus',
        title: `Redirect ${step.playerName}`,
        description: 'Choose the player whose ability receives the redirect.',
        fields: [
          hidden('player', player),
          hidden('status', status.key),
          hidden('active', true),
          hidden('night', game.night),
          {
            key: 'target',
            label: 'Redirect target',
            type: 'select',
            required: true,
            options: others.map((p) => ({ value: p.id, label: p.name })),
            value: others[0]?.id ?? '',
          },
        ],
      });
      return;
    }
    void submit(
      {
        action: 'setPlayerStatus',
        title: 'Change player state',
        description: '',
        fields: [],
      },
      {
        player,
        status: status.key,
        active: !status.active,
        night: game.night,
      },
    );
  };
  return (
    <fieldset className="status-bubbles" aria-label="Player status">
      {step.statuses.map((status) => (
        <button
          type="button"
          key={status.key}
          className={status.active ? 'status-active' : undefined}
          disabled={
            !socket.connected ||
            actionPending('setPlayerStatus', { player }) !== 'idle'
          }
          aria-pressed={status.active}
          aria-label={
            'locked' in status && status.locked
              ? `Edit ${step.playerName}'s character`
              : `${status.active ? 'Remove' : 'Add'} ${status.name.toLowerCase()} for ${step.playerName}`
          }
          onClick={() => press(status)}
        >
          {status.active ? status.name : `Not ${status.name.toLowerCase()}`}
        </button>
      ))}
    </fieldset>
  );
}
