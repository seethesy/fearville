// A role's or a curse's name on a tile or a button. A name that is too long
// for it gets a smaller font, down to 11px, and never breaks inside a word;
// a grid of tiles then has fewer in a row instead (`tileRoom`). The look is
// `.fit-name` and `.fit-tiles` in app/styles/parts.css.
import type { CSSProperties, ReactNode } from 'react';
import { longestWord } from '@/lib/name-width';
import { cn } from '@/lib/utils';

export function FitName({
  name,
  className,
  hidden,
  children = name,
}: {
  /** The words to fit. */
  name: string;
  className?: string;
  /** Hides it from screen readers, where the button says the name itself. */
  hidden?: boolean;
  /** What stands there when it is more than the plain name. */
  children?: ReactNode;
}) {
  return (
    <span
      className={cn('fit-name', className)}
      style={{ '--word': longestWord(name) } as CSSProperties}
      aria-hidden={hidden}
    >
      {children}
    </span>
  );
}

/** What a wall of tiles needs to know of its names: a tile is never narrower
 * than the longest word among them at the smallest font size. */
export const tileRoom = (names: readonly string[]) =>
  ({ '--longest': Math.max(0, ...names.map(longestWord)) }) as CSSProperties;
