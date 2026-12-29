import { Line, Loading, LoadingCard } from '@/components/loading';
import type { Pattern } from '@/lib/rite/types';
import { HowToPlayText } from './how-to-play';

function Pieces({ count }: { count: number }) {
  return Array.from({ length: count }, (_, index) => (
    <span key={index} className="loading-fill" />
  ));
}

/** A saved or challenge link can arrive before we know which game it opens. */
function Board({ pattern }: { pattern?: Pattern }) {
  switch (pattern) {
    case 'board':
      return (
        <div className="escape-puzzle">
          <div className="escape-frame loading-blocks">
            <Pieces count={7} />
          </div>
        </div>
      );
    case 'lab':
      return (
        <div className="lab-puzzle">
          <div className="lab-viewport">
            <div className="lab-shelves loading-vials">
              <Pieces count={10} />
            </div>
          </div>
          <div className="puzzle-selection">
            <Line width="40%" />
          </div>
        </div>
      );
    case 'grid':
      return (
        <div className="case">
          <div className="case-board">
            <div className="loading-street">
              <Pieces count={15} />
            </div>
            <LoadingCard />
          </div>
        </div>
      );
    case 'ritual':
      return (
        <div className="loading-altar">
          <Pieces count={3} />
          <LoadingCard />
        </div>
      );
    default:
      return <LoadingCard />;
  }
}

export function PuzzleLoading({ pattern }: { pattern?: Pattern }) {
  return (
    <Loading className="puzzle-loading">
      <div className="puzzle-player" data-pattern={pattern}>
        <div className="puzzle-metrics">
          {pattern !== 'grid' && <Line width="65%" />}
          <span className="puzzle-clock loading-fill" />
        </div>
        {pattern && <HowToPlayText pattern={pattern} />}
        <div className="puzzle-board">
          <Board pattern={pattern} />
        </div>
        <div className="puzzle-dock">
          <div className="puzzle-tools">
            <span className="puzzle-undo loading-fill" />
            <span className="puzzle-reset loading-fill" />
          </div>
        </div>
      </div>
    </Loading>
  );
}
