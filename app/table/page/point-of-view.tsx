'use client';
import { BubblePicker } from '@/components/bubble-picker';
import { type TableContext } from './display.tsx';

/** Whose view a Sandbox host or an observer is looking at, and the switch. */
export function PointOfView({
  game,
  name,
  sandboxPov,
  setSandboxPov,
  setSelected,
}: Pick<
  TableContext,
  'game' | 'name' | 'sandboxPov' | 'setSandboxPov' | 'setSelected'
>) {
  if (!game.sandboxHost && !game.observer) return null;
  return (
    <section
      className="panel sandbox-toolbar"
      aria-label={
        game.observer ? 'Observer point of view' : 'Sandbox point of view'
      }
    >
      <div>
        <strong>
          {sandboxPov === 'host'
            ? 'Storyteller view'
            : `Viewing as ${name(sandboxPov)}`}
        </strong>
        <p className="sandbox-status">
          {game.observer
            ? 'Observing a live table · read-only'
            : 'Sandbox · timers disabled'}
        </p>
      </div>
      <BubblePicker
        label="Point of view"
        kind="plain"
        options={[
          { value: 'host', label: 'Storyteller' },
          ...game.players
            .filter((player) =>
              game.observer ? !player.departed : player.dummy,
            )
            .map((player) => ({ value: player.id, label: player.name })),
        ]}
        value={sandboxPov}
        onChange={(pov) => {
          setSelected(null);
          setSandboxPov(pov);
        }}
      />
    </section>
  );
}
