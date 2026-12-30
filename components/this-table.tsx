'use client';
import { Flame, MessagesSquare } from 'lucide-react';
import { PillSwitch } from '@/components/pill-switch';
import { useRemoteSwitches } from '@/components/remote-switches';
import { playSound } from '@/components/hub/sound';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import { postAction, useLiveSave } from '@/hooks/use-live-save';
import { publicEnabled } from '@/lib/flags/catalog';
import type { GameView } from '@/lib/game/view';

// How this table plays, in the words the Host a Table popup, the Storyteller's
// lobby and Controls and a player's lobby share: online or in person.

const WHERE = [
  { id: 'person', label: 'In person', Icon: Flame },
  { id: 'online', label: 'Online', Icon: MessagesSquare },
] as const;

/** In person or Online. */
export function WhereSwitch({
  online,
  disabled,
  onChange,
}: {
  online: boolean;
  disabled?: boolean;
  onChange: (online: boolean) => void;
}) {
  return (
    <PillSwitch
      label="Where you play"
      options={WHERE}
      value={online ? 'online' : 'person'}
      disabled={disabled}
      onChange={(id) => {
        onChange(id === 'online');
        playSound('ui.toggle');
      }}
    />
  );
}

/**
 * The Storyteller's own table, changed the moment a control is tapped. A table
 * can always go back to in person; going online needs the admin's Online Play
 * switch. Nothing shows where there is nothing to change: the Sandbox and a
 * table the AI Storyteller runs keep what they have.
 */
export function ThisTable({
  game,
  refresh,
  heading,
}: {
  game: GameView;
  refresh: () => Promise<void>;
  /** The panel's title on screen; without it only screen readers hear it. */
  heading?: boolean;
}) {
  const switches = useRemoteSwitches();
  const offered = !!game.online || publicEnabled(switches, 'online');
  const own = game.host && !game.observer;
  if (!own || game.sandbox || game.storyteller || !offered) return null;
  return (
    <section className="panel this-table" aria-label="This table">
      {heading && <h2>This table</h2>}
      <div className="table-choices">
        <LiveWhere {...{ game, refresh }} />
      </div>
    </section>
  );
}

function LiveWhere({
  game,
  refresh,
}: {
  game: GameView;
  refresh: () => Promise<void>;
}) {
  const actionFetch = useTableActions();
  const connected = useTableOnline();
  const { value, save, error } = useLiveSave<boolean>({
    saved: !!game.online,
    refresh,
    send: (online) =>
      postAction(
        actionFetch,
        { action: 'setOnline', online, version: game.version },
        'The table did not change. Try again.',
      ),
  });
  return (
    <>
      <WhereSwitch online={value} disabled={!connected} onChange={save} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

/** What a player in the lobby reads about the table they sit at. */
export function TableFacts({ game }: { game: GameView }) {
  if (game.sandbox) return null;
  const { label, Icon } = WHERE[game.online ? 1 : 0];
  return (
    <ul className="table-facts" aria-label="This table">
      <li>
        <Icon aria-hidden="true" />
        {label}
      </li>
    </ul>
  );
}
