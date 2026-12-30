// What the Storyteller reads about a curse that suits a role badly
// (`curseWarnings` of their own view). Nothing waits for it.
import { TriangleAlert } from 'lucide-react';
import type { CurseWarning as Warning } from '@/lib/game/types';

type On = {
  /** The Storyteller's `curseWarnings`; undefined where a script has none. */
  warnings: readonly Warning[] | undefined;
  curse: string | null | undefined;
  role: string | null | undefined;
};

const warningOf = ({ warnings, curse, role }: On) =>
  warnings?.find((w) => w.curse === curse && (w.role ?? role) === role)?.text;

function Text({ text }: { text: string }) {
  return (
    <>
      <TriangleAlert aria-hidden="true" />
      <span>
        <span className="sr-only">Warning: </span>
        {text}
      </span>
    </>
  );
}

/** Where a curse is placed. It stands empty until there is something to say,
 * so a screen reader hears the warning as it appears. */
export function CurseWarning(on: On) {
  if (!on.warnings) return null;
  const text = warningOf(on);
  return (
    <output className="curse-warning">{text && <Text text={text} />}</output>
  );
}

/** Where the curse is only listed: read along with its row. */
export function CurseNote(on: On) {
  const text = warningOf(on);
  return (
    text && (
      <span className="curse-warning">
        <Text text={text} />
      </span>
    )
  );
}
