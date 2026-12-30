import { Line, Loading, LoadingCard } from '@/components/loading';
import type { RoomGame } from '@/lib/puzzles/games';
import { HowToPlayText } from './how-to-play';
import { SceneWaiting } from './spell-scene';

function Pieces({ count }: { count: number }) {
  return Array.from({ length: count }, (_, index) => (
    <span key={index} className="loading-fill" />
  ));
}

/** A saved or challenge link can arrive before we know which game it opens. */
function Board({ pattern }: { pattern?: RoomGame }) {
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
    case 'souls':
    case 'seal':
      return (
        <div className="loading-squares">
          <Pieces count={25} />
        </div>
      );
    case 'spell':
      return (
        <div className="spell-board">
          <div className="spell-scene">
            <SceneWaiting />
          </div>
        </div>
      );
    default:
      return <LoadingCard />;
  }
}

export function PuzzleLoading({ pattern }: { pattern?: RoomGame }) {
  return (
    <Loading className="puzzle-loading">
      <div className="puzzle-player" data-pattern={pattern}>
        <div className="puzzle-metrics">
          {pattern !== 'grid' && pattern !== 'spell' && <Line width="65%" />}
          <span className="puzzle-clock loading-fill" />
        </div>
        {pattern && <HowToPlayText pattern={pattern} />}
        <div className="puzzle-board">
          <Board pattern={pattern} />
        </div>
        {pattern !== 'spell' && (
          <div className="puzzle-dock">
            <div className="puzzle-tools">
              <span className="puzzle-tool loading-fill" />
              <span className="puzzle-tool loading-fill" />
            </div>
          </div>
        )}
      </div>
    </Loading>
  );
}
