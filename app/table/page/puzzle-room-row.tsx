import { ChevronRight, Puzzle } from 'lucide-react';
import AppLink from '@/components/app-link';

/**
 * With the Night Rite off, the Storyteller's Game tab keeps one compact row
 * that opens the Puzzle Room; the Puzzle Room links back to the table.
 */
export function PuzzleRoomRow() {
  return (
    <section
      className="panel control-card puzzle-room-row"
      aria-label="Puzzles"
    >
      <AppLink className="control-row" href="/puzzles?from=table">
        <span className="control-tile">
          <Puzzle aria-hidden="true" />
        </span>
        <span className="control-label">Puzzle Room</span>
        <ChevronRight className="control-chevron" aria-hidden="true" />
      </AppLink>
    </section>
  );
}
