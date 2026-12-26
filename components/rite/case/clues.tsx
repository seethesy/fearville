'use client';
/* eslint-disable jsx-a11y/prefer-tag-over-role -- The handle is a separator that is focused and pulled, which an hr is not. */
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as Press,
  type RefObject,
} from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { EASE, MOTION, prefersReducedMotion } from '@/lib/motion';
import { playSound } from '@/components/hub/sound';

export type CaseClue = {
  id: string;
  text: string;
  /** Not to be read yet: `text` says when. */
  sealed?: boolean;
  /** A false clue, for Evil only. */
  forged?: boolean;
};

/** The panel's height: at least this, and folded when pulled below that. */
const LEAST = 100;
const FOLDS = 62;
const KEY_STEP = 32;
/** What it needs for its bar and two clues of two lines. */
const TWO_CLUES = 182;
const between = (low: number, value: number, high: number) =>
  Math.min(high, Math.max(low, value));

/** The size a player gave the panel, kept while they stay with one case. */
let kept: { name: string; height: number; folded: boolean } | undefined;

/** How far up the panel may reach: not past the board, nor off the screen. */
function limit(element: HTMLElement | null) {
  const board = element?.closest('.case-board')?.getBoundingClientRect();
  if (!element || !board) return LEAST;
  const bottom = Math.min(
    element.getBoundingClientRect().bottom,
    window.innerHeight,
  );
  return Math.max(LEAST, Math.floor(bottom - Math.max(0, board.top) - 8));
}

/**
 * How tall the panel is. It opens at half the height of the notes under it,
 * and a pull on its top edge, the arrow keys on its handle or a fold change
 * that. It never reaches past the top of the board or of the screen.
 */
function useHeight(name: string, panelRef: RefObject<HTMLElement | null>) {
  const [height, setHeight] = useState(
    kept?.name === name ? kept.height : undefined,
  );
  const [folded, setFolded] = useState(kept?.name === name && kept.folded);
  const [most, setMost] = useState(LEAST);
  const pull = useRef<{
    pointer: number;
    y: number;
    from: number;
    wanted: number;
    far: boolean;
  } | null>(null);
  useEffect(() => {
    if (height !== undefined) kept = { name, height, folded };
  }, [name, height, folded]);

  const resize = useCallback(
    (to: number) => {
      const top = limit(panelRef.current);
      setMost(top);
      setHeight(between(LEAST, Math.round(to), top));
    },
    [panelRef],
  );
  useLayoutEffect(() => {
    // The panel's parent holds the notes, their title bar included.
    const notes = panelRef.current?.parentElement;
    if (height === undefined && notes)
      resize(Math.max(TWO_CLUES, notes.offsetHeight / 2));
  }, [height, panelRef, resize]);

  const move = useEffectEvent((event: PointerEvent) => {
    const now = pull.current;
    if (!now || event.pointerId !== now.pointer || folded) return;
    now.wanted = now.from + now.y - event.clientY;
    now.far ||= Math.abs(now.y - event.clientY) > 4;
    if (now.far) resize(now.wanted);
  });
  const end = useEffectEvent((event: PointerEvent) => {
    const now = pull.current;
    if (!now || event.pointerId !== now.pointer) return;
    pull.current = null;
    if (event.type === 'pointercancel') return;
    if (folded) setFolded(false);
    else if (now.wanted < FOLDS) {
      setHeight(now.from);
      setFolded(true);
    }
  });
  // A turned phone or a smaller window: the panel stays inside the screen.
  const fit = useEffectEvent(() => {
    if (height !== undefined && !folded) resize(height);
  });
  useEffect(() => {
    const moved = (event: PointerEvent) => move(event);
    const ended = (event: PointerEvent) => end(event);
    const sized = () => fit();
    window.addEventListener('pointermove', moved);
    window.addEventListener('pointerup', ended);
    window.addEventListener('pointercancel', ended);
    window.addEventListener('resize', sized);
    return () => {
      window.removeEventListener('pointermove', moved);
      window.removeEventListener('pointerup', ended);
      window.removeEventListener('pointercancel', ended);
      window.removeEventListener('resize', sized);
    };
  }, []);

  return {
    height,
    folded,
    most,
    fold: () => setFolded(!folded),
    /** On the bar along the top edge. */
    onPull: (event: Press<HTMLElement>) => {
      if (
        event.button !== 0 ||
        height === undefined ||
        (event.target as Element).closest('button')
      )
        return;
      pull.current = {
        pointer: event.pointerId,
        y: event.clientY,
        from: height,
        wanted: height,
        far: false,
      };
    },
    onKey: (event: KeyboardEvent) => {
      const to = {
        ArrowUp: (height ?? 0) + KEY_STEP,
        ArrowDown: (height ?? 0) - KEY_STEP,
        Home: LEAST,
        End: Infinity,
      }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      resize(to);
    },
  };
}

/** The open clues in the order given, then the crossed-out ones. */
const inOrder = (clues: CaseClue[], marked: readonly string[]) => [
  ...clues.filter(({ id }) => !marked.includes(id)),
  ...marked.flatMap((id) => clues.find((clue) => clue.id === id) ?? []),
];

/** Slides the rows of a list from where they were to where they are now. */
function useSlides(listRef: RefObject<HTMLElement | null>) {
  const before = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const now = new Map<string, number>();
    for (const row of listRef.current?.children ?? []) {
      if (!(row instanceof HTMLElement)) continue;
      const id = row.dataset.clue!;
      now.set(id, row.offsetTop);
      const by = (before.current.get(id) ?? row.offsetTop) - row.offsetTop;
      if (!by || prefersReducedMotion() || !row.animate) continue;
      const far = Math.abs(by) > 90;
      // The one that goes a long way passes behind the others.
      row.style.setProperty('z-index', far ? '0' : '1');
      row.animate(
        [{ transform: `translateY(${by}px)` }, { transform: 'none' }],
        {
          duration: far ? MOTION.clueFar : MOTION.clueNear,
          easing: EASE.inOut,
        },
      ).onfinish = () => {
        row.style.removeProperty('z-index');
      };
    }
    before.current = now;
  });
}

function ClueList({
  clues,
  marked,
  onMark,
}: {
  clues: CaseClue[];
  marked: readonly string[];
  onMark: (id: string) => void;
}) {
  // The list goes by the marks as they were a moment ago, so that a clue is
  // crossed out before it leaves.
  const [settled, setSettled] = useState(marked);
  const list = useRef<HTMLUListElement>(null);
  useSlides(list);
  // How many lines of text the last tapped clue has: its rule takes them one
  // after another.
  const [lines, setLines] = useState<Record<string, number>>({});
  // The next tap on another clue moves both at once, a moment after it.
  const last = marked.at(-1);
  const wait = prefersReducedMotion()
    ? 0
    : marked.length < settled.length || last === undefined
      ? MOTION.clueWipe
      : MOTION.clueLine * (lines[last] ?? 1) + MOTION.quick;
  useEffect(() => {
    const timer = setTimeout(() => setSettled(marked), wait);
    return () => clearTimeout(timer);
  }, [marked, wait]);
  return (
    <ul className="case-clue-list" ref={list}>
      {inOrder(clues, settled).map((clue) => {
        const crossed = marked.includes(clue.id);
        return (
          <li key={clue.id} data-clue={clue.id}>
            {clue.sealed ? (
              <p className="case-clue" data-sealed>
                {clue.text}
              </p>
            ) : (
              <button
                type="button"
                className="case-clue"
                aria-pressed={crossed}
                style={{ '--lines': lines[clue.id] ?? 1 } as CSSProperties}
                onClick={(event) => {
                  const count =
                    event.currentTarget
                      .querySelector('.case-clue-text')
                      ?.getClientRects().length || 1;
                  setLines({ ...lines, [clue.id]: count });
                  playSound(crossed ? 'case.clue.wipe' : 'case.clue.cross');
                  onMark(clue.id);
                }}
              >
                {clue.forged && <b>FORGED</b>}
                <span className="case-clue-text">{clue.text}</span>
                {crossed && <span className="sr-only"> (crossed out)</span>}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The clues, in a panel that floats over the bottom of the notes. Its top edge
 * is pulled to resize it, and it folds to a small bar that says how many are
 * left. On a wide board it stands beside the street instead.
 */
export function CaseClues({
  name,
  clues,
  marked,
  panelRef,
  onMark,
}: {
  /** Names the case: the panel keeps its size while this one is played. */
  name: string;
  clues: CaseClue[];
  marked: readonly string[];
  panelRef: RefObject<HTMLElement | null>;
  onMark: (id: string) => void;
}) {
  const size = useHeight(name, panelRef);
  const own = clues.filter((clue) => !clue.forged);
  const forged = clues.filter((clue) => clue.forged);
  const left = own.filter(
    (clue) => !clue.sealed && !marked.includes(clue.id),
  ).length;
  const list = { marked, onMark };
  return (
    <section
      className="case-clues"
      aria-label="Clues"
      ref={panelRef}
      data-folded={size.folded || undefined}
      style={{ '--clues-high': `${size.height ?? 0}px` } as CSSProperties}
    >
      {/* The whole bar can be pulled; its handle has the keyboard. */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <div className="case-bar" onPointerDown={size.onPull}>
        {!size.folded && (
          /* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */
          <div
            role="separator"
            className="case-clues-handle"
            aria-orientation="horizontal"
            aria-label="Height of the clues"
            aria-valuemin={LEAST}
            aria-valuemax={size.most}
            aria-valuenow={size.height ?? LEAST}
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
            onKeyDown={size.onKey}
          />
        )}
        <h3>Clues</h3>
        <span className="case-clues-left">{left} left</span>
        <button
          type="button"
          className="icon-button"
          aria-expanded={!size.folded}
          aria-label={size.folded ? 'Open the clues' : 'Fold the clues'}
          onClick={size.fold}
        >
          {size.folded ? (
            <ChevronUp aria-hidden="true" />
          ) : (
            <ChevronDown aria-hidden="true" />
          )}
        </button>
      </div>
      <div className="case-clues-body" hidden={size.folded}>
        <ClueList clues={own} {...list} />
        {forged.length > 0 && (
          <div className="case-forged">
            <h4>Extra clues · Evil only</h4>
            <ClueList clues={forged} {...list} />
          </div>
        )}
      </div>
    </section>
  );
}
