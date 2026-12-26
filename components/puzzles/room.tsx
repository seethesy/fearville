'use client';
import { useRef, type ReactNode, type RefObject } from 'react';
import { ArrowLeft } from 'lucide-react';
import AppLink from '@/components/app-link';
import { HubShell } from '@/components/hub/shell';
import { useTabChange } from '@/hooks/use-page-motion';

/** One part of the Puzzle Room. Its content is drawn only while it shows. */
export type RoomTab = { id: string; label: string; content: () => ReactNode };

/**
 * The Puzzle Room outside a puzzle: a row of tabs, and what the current one
 * holds. A tab is listed once its feature exists; one alone needs no row.
 */
export function PuzzleRoom({
  tabs,
  tab,
  onTab,
  fromTable = false,
  screen,
}: {
  tabs: readonly RoomTab[];
  tab: string;
  onTab: (tab: string) => void;
  /** Opened from a table: the way back leads the screen. */
  fromTable?: boolean;
  screen?: RefObject<HTMLDivElement | null>;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const current = tabs.find(({ id }) => id === tab) ?? tabs[0];
  useTabChange(current.id, () => (panel.current ? [panel.current] : []));
  return (
    <HubShell active="Puzzles" className="puzzle-room">
      <div className="puzzle-arcade puzzle-chooser" ref={screen}>
        <h1 className="sr-only" tabIndex={-1}>
          Puzzle Room
        </h1>
        {fromTable && (
          <AppLink className="secondary puzzle-table-back" href="/table">
            <ArrowLeft aria-hidden="true" size={18} />
            Back to the table
          </AppLink>
        )}
        {tabs.length > 1 && (
          <fieldset
            className="tab-row puzzle-room-tabs"
            aria-label="Puzzle Room sections"
          >
            {tabs.map(({ id, label }) => (
              <button
                type="button"
                key={id}
                aria-pressed={id === current.id}
                onClick={() => onTab(id)}
              >
                {label}
              </button>
            ))}
          </fieldset>
        )}
        <div
          key={current.id}
          ref={panel}
          className="puzzle-room-panel"
          data-tab={current.id}
        >
          {current.content()}
        </div>
      </div>
    </HubShell>
  );
}
