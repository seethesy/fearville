// Whether the player who carries a curse is told about it, in words: Hidden or
// Known.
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

/** The word itself, beside the curse's icon, whose corner shows the same as an
 * eye (components/role-icon.tsx). */
export function CurseMark({ curse }: { curse: Told }) {
  return <span className="curse-mark">{curseWord(curse)}</span>;
}

/** A curse's name where only its icon shows whether the player is told: a
 * screen reader hears that too. */
export function CurseName({
  curse,
}: {
  curse: Pick<CurseDef, 'name' | 'hidden'>;
}) {
  return (
    <>
      {curse.name}
      <span className="sr-only">, {curseWord(curse).toLowerCase()} curse</span>
    </>
  );
}
