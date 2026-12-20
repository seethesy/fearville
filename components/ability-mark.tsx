// The eight shared marks, one for each kind of ability
// (lib/game/ability-kinds.ts). A mark sits on or beside an avatar or role
// icon: small, in the foreground colour, never a team colour, and the same
// for every role of its kind. It is drawn still; inside a playing sent card
// (`.ability-sent[data-play]`, app/styles/motion.css) it plays once in
// its kind's MARK_LENGTH ms, moving only transform and opacity. Its look and timing
// depend on the kind alone, never on the outcome.
import type { CSSProperties } from 'react';
import { markLength, type AbilityKind } from '@/lib/game/ability-kinds';

export { markLength };

/** The badge glyph of each kind, drawn like the role icons (24 × 24 strokes). */
const GLYPHS: Record<AbilityKind, string> = {
  learn: 'M10.5 10.5m-5.5 0a5.5 5.5 0 1 0 11 0 5.5 5.5 0 1 0-11 0 M15 15l5 5',
  protect: 'M12 3l7 3v5q0 6-7 10-7-4-7-10V6z',
  harm: 'M5 19L19 5 M5 13l8-8 M11 19l8-8',
  'curse-or-control':
    'M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z M12 8v8 M8.5 10l7 4 M15.5 10l-7 4',
  'start-knowledge': 'M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z',
  declaration: 'M4 10v4l11 5V5z M15 9h2a3 3 0 0 1 0 6h-2 M7 15l1 5h3',
  triggered: 'M13 2L5 13h6l-1 9 8-12h-6z',
  passive: 'M12 12m-7 0a7 7 0 1 0 14 0 7 7 0 1 0-14 0 M12 12h.01',
};

/** What each kind draws over the avatar, besides its badge. */
function Overlay({ kind }: { kind: AbilityKind }) {
  switch (kind) {
    case 'learn':
      return (
        <span className="mark-lens">
          <i />
        </span>
      );
    case 'protect':
      return <span className="mark-ring" />;
    case 'harm':
      return (
        <span className="mark-strokes">
          <i />
          <i />
          <i />
        </span>
      );
    case 'curse-or-control':
      return <span className="mark-ring is-dashed" />;
    case 'declaration':
      return (
        <span className="mark-rays">
          <i />
          <i />
          <i />
        </span>
      );
    case 'triggered':
      return <span className="mark-pulse" />;
    case 'passive':
      return <span className="mark-ring is-thin" />;
    case 'start-knowledge':
      return null;
  }
}

/**
 * One kind's mark over the avatar (or icon) it sits in. `index` of `count`
 * staggers a mark that passes across several chosen players (the lens).
 */
export function AbilityMark({
  kind,
  index = 0,
  count = 1,
}: {
  kind: AbilityKind;
  index?: number;
  count?: number;
}) {
  return (
    <span
      className="ability-mark"
      data-kind={kind}
      aria-hidden="true"
      style={
        {
          '--mark-length': `${markLength(kind)}ms`,
          '--mark-i': index,
          '--mark-n': Math.max(1, count),
        } as CSSProperties
      }
    >
      <Overlay kind={kind} />
      {kind !== 'harm' && (
        <span className="mark-badge">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={GLYPHS[kind]} />
          </svg>
        </span>
      )}
    </span>
  );
}
