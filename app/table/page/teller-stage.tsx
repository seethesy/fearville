'use client';
import { VoteLanterns } from '@/components/table-marks/lanterns';
import type { GameView } from '@/lib/game/view';
import { NomineePicture } from './nominee-picture.tsx';

/**
 * Who stands on the scaffold: the player's picture with the Doomed plank as
 * the players see it, then one lantern for each vote an execution needs, or
 * the player's name while there is no count. It stands on the scene, between
 * the page's title and its first card.
 */
export function TellerStage({
  game,
  id,
  name,
  by,
  doomed,
  votes,
  news,
}: {
  game: Pick<GameView, 'players'>;
  id: string;
  name: (id: string) => string;
  /** Who nominated them, where that is said. */
  by?: string;
  doomed: string;
  votes?: { yes: number; needed: number };
  /** What everyone was told as they died. */
  news?: string;
}) {
  return (
    <section className="teller-stage" aria-label={name(id)}>
      <NomineePicture game={game} id={id} doomed={doomed} />
      {votes ? (
        <VoteLanterns
          yes={Math.min(votes.yes, votes.needed)}
          needed={votes.needed}
        />
      ) : (
        <p>
          <strong>{name(id)}</strong>
          {by && <small>by {name(by)}</small>}
        </p>
      )}
      {news && <p className="execution-news">{news}</p>}
    </section>
  );
}
