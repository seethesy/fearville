'use client';
import { Flame, MessagesSquare, Star } from 'lucide-react';
import { PillSwitch } from '@/components/pill-switch';
import { useRemoteSwitches } from '@/components/remote-switches';
import { SwitchRow } from '@/components/hub/setting-switch';
import { playSound } from '@/components/hub/sound';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import { postAction, useLiveSave } from '@/hooks/use-live-save';
import { publicEnabled } from '@/lib/flags/catalog';
import { pageRated, RATED_NEEDS_AI } from '@/lib/game/rated';
import type { GameView } from '@/lib/game/view';

// How this table plays, in the words the Host a Table popup, the Storyteller's
// lobby and Controls and a player's lobby share: online or in person, and
// whether the game is rated.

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

/** The admin's rule that only games the AI Storyteller runs are rated. */
export const useRatedNeedsAi = () =>
  publicEnabled(useRemoteSwitches(), 'ai.rated');

/**
 * Whether the game counts for Elo. While the admin's rule keeps it from being
 * rated (`needsAi`) it is off, cannot be turned on and says why.
 */
export function RatedSwitch({
  rated,
  needsAi,
  disabled,
  error,
  onChange,
}: {
  rated: boolean;
  needsAi?: boolean;
  disabled?: boolean;
  error?: string;
  onChange: (rated: boolean) => void;
}) {
  const kept = needsAi && !rated;
  return (
    <SwitchRow
      label="Rated"
      note={kept ? RATED_NEEDS_AI : undefined}
      on={rated}
      disabled={disabled || kept}
      error={error}
      onChange={onChange}
    />
  );
}

/**
 * The Storyteller's own table, changed the moment a control is tapped. A table
 * can always go back to in person; going online needs the admin's Online Play
 * switch. Whether the game is rated is settled once it starts. The Sandbox and
 * a table the AI Storyteller runs have nothing to change here.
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
  if (!own || game.sandbox || game.storyteller) return null;
  return (
    <section className="panel this-table" aria-label="This table">
      {heading && <h2>This table</h2>}
      <div className="table-choices">
        {offered && <LiveWhere {...{ game, refresh }} />}
        <LiveRated {...{ game, refresh }} />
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

function LiveRated({
  game,
  refresh,
}: {
  game: GameView;
  refresh: () => Promise<void>;
}) {
  const actionFetch = useTableActions();
  const connected = useTableOnline();
  const needsAi = useRatedNeedsAi();
  const { value, save, error } = useLiveSave<boolean>({
    saved: game.ranked,
    refresh,
    send: (ranked) =>
      postAction(
        actionFetch,
        { action: 'setRanked', ranked, version: game.version },
        'The table did not change. Try again.',
      ),
  });
  return (
    <RatedSwitch
      rated={pageRated({ ...game, ranked: value }, needsAi)}
      needsAi={needsAi && !game.storyteller}
      disabled={!connected || game.phase !== 'lobby'}
      error={error}
      onChange={save}
    />
  );
}

/** The same switch where the AI Storyteller runs the table: its organizer's. */
export function OrganizerRated({
  game,
  refresh,
}: {
  game: GameView;
  refresh: () => Promise<void>;
}) {
  if (!game.storyteller?.organizer) return null;
  return (
    <div className="table-choices">
      <LiveRated {...{ game, refresh }} />
    </div>
  );
}

/** What a player in the lobby reads about the table they sit at. */
export function TableFacts({ game }: { game: GameView }) {
  const needsAi = useRatedNeedsAi();
  if (game.sandbox) return null;
  const { label, Icon } = WHERE[game.online ? 1 : 0];
  return (
    <ul className="table-facts" aria-label="This table">
      <li>
        <Icon aria-hidden="true" />
        {label}
      </li>
      <li>
        <Star aria-hidden="true" />
        {pageRated(game, needsAi) ? 'Rated' : 'Not rated'}
      </li>
    </ul>
  );
}
