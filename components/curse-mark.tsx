// Whether the player who carries a curse is told about it, for the
// Storyteller: a closed eye and Hidden, or an open eye and Known.
import { Eye, EyeClosed } from 'lucide-react';
import type { CurseDef } from '@/lib/game/types';

type Told = Pick<CurseDef, 'hidden'>;

export const curseWord = ({ hidden }: Told) => (hidden ? 'Hidden' : 'Known');

/** A curse as a screen reader hears it: "Drunk, hidden curse". */
export const curseLabel = (curse: Pick<CurseDef, 'name' | 'hidden'>) =>
  `${curse.name}, ${curseWord(curse).toLowerCase()} curse`;

/** The same in a sentence, for the curse's card. */
export const curseTold = ({ hidden }: Told) =>
  hidden
    ? 'The player is not told about this curse.'
    : 'The player knows they have this curse.';

export function CurseMark({ curse }: { curse: Told }) {
  const Icon = curse.hidden ? EyeClosed : Eye;
  return (
    <span className="curse-mark">
      <Icon aria-hidden="true" />
      {curseWord(curse)}
    </span>
  );
}
