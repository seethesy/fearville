'use client';
// The execution stage as a player sees it: the nominee standing on it, who
// nominated them, and one lantern for each Yes an execution needs.
import type { ReactNode } from 'react';
import { VoteLanterns } from '@/components/table-marks/lanterns';
import { type TableContext } from './display.tsx';
import { NomineePicture } from './nominee-picture.tsx';

/** "You" for the viewer, their name for everyone else. */
export const calledBy = (
  { game, name }: Pick<TableContext, 'game' | 'name'>,
  id: string,
) => (id === game.me ? 'You' : name(id));

export function Stage({
  game,
  nominee,
  doomed,
  children,
}: Pick<TableContext, 'game'> & {
  nominee: string;
  /** Who carries the Doomed plank. */
  doomed: string;
  children?: ReactNode;
}) {
  return (
    <div className="day-stage">
      <NomineePicture game={game} id={nominee} doomed={doomed} />
      {children}
    </div>
  );
}

/**
 * The Yes votes against the number needed: a lantern for each, with how many
 * there are beyond it. Screen readers hear one sentence when the count
 * changes, not each lantern.
 */
export function StageLanterns({
  yes,
  needed,
  children,
}: {
  yes: number;
  needed: number;
  /** The count in words, for the eye. */
  children: ReactNode;
}) {
  return (
    <section className="stage-count" aria-label="Vote count">
      <div className="stage-lanterns" aria-hidden="true">
        <VoteLanterns yes={yes} needed={needed} />
        {yes > needed && <b className="figure">+{yes - needed}</b>}
      </div>
      <output className="sr-only">
        {yes} of {needed} {needed === 1 ? 'vote' : 'votes'} needed
      </output>
      <p className="stage-words">{children}</p>
    </section>
  );
}
