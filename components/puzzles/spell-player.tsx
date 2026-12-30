'use client';
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import {
  onPage,
  inScene,
  type Cauldron,
  type View,
} from '@/components/rite/art/spell/cauldron';
import type { Point } from '@/components/rite/art/spell/math';
import {
  BUTTON,
  ENTER,
  inPot,
  SHUFFLE,
  stoneAt,
} from '@/components/rite/art/spell/table';
import { shuffled } from '@/lib/puzzles/spell/moments';
import { castText, readBoard } from '@/lib/puzzles/spell/read';
import {
  castSpell,
  spellSolved,
  type SpellPlay,
  type SpellView,
} from '@/lib/puzzles/spell/play';
import { openingHere, SceneFrame, useScene } from './spell-scene';

/** How the letters of a puzzle stand after a shuffle, for as long as the page
 * holds it: a pause takes the board away and brings it back. */
const orders = new WeakMap<SpellView, string[]>();

/** A finger or a mouse button that is down on a stone. */
type Hold = {
  pointer: number;
  at: Point;
  /** It came down on the last letter chosen. */
  last: boolean;
  /** It went from stone to stone, so letting go casts. */
  moved: boolean;
};
/** How far apart a fast finger is looked at on its way. */
const STRIDE = 10;

type Props = {
  board: SpellView;
  state: SpellPlay;
  /** A word that counts: right, extra or placed already. */
  send: (word: string) => void;
  disabled: boolean;
  say: (text: string) => void;
  /** The puzzle is new: the cauldron throws it out first. */
  entry?: boolean;
  /** The board can be played now. */
  onReady?: () => void;
  /** The ending has played. */
  onEnded?: () => void;
};

/** The cauldron as the player works it: what is lit, and what a cast does. */
function useSpelling({
  board,
  state,
  send,
  disabled,
  say,
  entry,
  onReady,
  onEnded,
}: Props) {
  // A cast is judged here at once, before the page has drawn the last one.
  const latest = useRef(state);
  const opened = useRef(!entry);
  const [letters, setLetters] = useState(
    () => orders.get(board) ?? board.letters.split(''),
  );
  const [chosen, setChosen] = useState<number[]>([]);
  const stage = useScene(
    board,
    () => ({
      letters,
      words: [...latest.current.placed],
      solved: spellSolved(latest.current),
      empty: !opened.current,
    }),
    (scene) => {
      setChosen([]);
      if (spellSolved(latest.current)) return onEnded?.();
      if (opened.current) return onReady?.();
      void openingHere().then(() => {
        if (scene.gone) return;
        const ready = () => {
          opened.current = true;
          onReady?.();
        };
        scene.open(ready);
        if (document.visibilityState === 'hidden') scene.settle();
      });
    },
  );
  /** The scene, while it takes input. */
  const live = () => {
    const scene = stage.scene.current;
    return scene?.free && opened.current && !disabled ? scene : null;
  };
  const shown = (scene: Cauldron) => setChosen([...scene.show.chosen]);
  /** One stone further, or one back when it is the last or the one before. */
  const pick = (scene: Cauldron, stone: number) => {
    const { chosen: lit } = scene.show;
    if (stone === lit.at(-1) || stone === lit.at(-2)) scene.takeBack();
    else if (!lit.includes(stone)) scene.choose(stone);
    else return false;
    shown(scene);
    return true;
  };
  const cast = (scene: Cauldron) => {
    const { show } = scene;
    const word = show.chosen.map((i) => show.letters[i]).join('');
    if (!word) return;
    const result = castSpell(board, latest.current, word);
    const { outcome } = result;
    const next = outcome === 'wrong' ? latest.current : result.play;
    if (outcome === 'right')
      scene.place(result.slot, spellSolved(next) ? onEnded : undefined);
    else if (outcome === 'again')
      scene.cast('again', result.slot, next.again[word] ?? 3);
    else scene.cast(outcome);
    say(castText(outcome, word, next));
    if (next !== latest.current) {
      latest.current = next;
      send(word);
    }
    shown(scene);
  };
  const clear = (scene: Cauldron) => {
    scene.clear();
    shown(scene);
  };
  const shuffle = (scene: Cauldron) => {
    if (scene.show.chosen.length) return;
    scene.shuffleTo(shuffled(letters.length));
    orders.set(board, scene.show.letters);
    setLetters(scene.show.letters);
    say('Letters shuffled.');
  };
  return { stage, letters, chosen, live, pick, cast, clear, shuffle };
}
type Spelling = ReturnType<typeof useSpelling>;

/** Going from stone to stone with a finger or a mouse. */
function useStroke({ stage, live, pick, cast, clear }: Spelling) {
  const hold = useRef<Hold>(null);
  /** A press is under way, whose click says nothing new. */
  const pressed = useRef(false);
  const { view } = stage;
  const pointOf = (
    event: { clientX: number; clientY: number },
    { left, top }: DOMRect,
  ) => inScene(view!, [event.clientX - left, event.clientY - top]);
  /** The system took the finger away, or another one joined it. */
  const drop = () => {
    if (!hold.current) return;
    hold.current = null;
    const scene = stage.scene.current;
    if (scene) clear(scene);
  };
  const go = (event: PointerEvent<HTMLElement>) => {
    const held = hold.current;
    const scene = live();
    if (!held || !scene || !view) return;
    const box = event.currentTarget.getBoundingClientRect();
    const samples = event.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const sample of [...samples, event.nativeEvent]) {
      const [x, y] = held.at;
      const to = pointOf(sample, box);
      const [across, down] = [to[0] - x, to[1] - y];
      const strides = Math.ceil(Math.hypot(across, down) / STRIDE);
      for (let i = 1; i <= strides; i++) {
        const stone = stoneAt(view.table, [
          x + (across * i) / strides,
          y + (down * i) / strides,
        ]);
        if (stone < 0 || stone === scene.show.chosen.at(-1)) continue;
        if (pick(scene, stone)) held.moved = true;
      }
      held.at = to;
    }
    scene.finger(held.at);
  };
  const handlers = {
    onClick() {
      pressed.current = false;
    },
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (hold.current) return drop();
      pressed.current = true;
      const scene = live();
      if (!scene || !view || event.button || !event.isPrimary) return;
      const at = pointOf(event, event.currentTarget.getBoundingClientRect());
      const stone = stoneAt(view.table, at);
      if (stone < 0) return;
      const last = scene.show.chosen.at(-1) === stone;
      hold.current = { pointer: event.pointerId, at, last, moved: false };
      event.currentTarget.setPointerCapture(event.pointerId);
      if (!last) pick(scene, stone);
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      if (hold.current?.pointer === event.pointerId) go(event);
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const held = hold.current;
      if (held?.pointer !== event.pointerId) return;
      go(event);
      hold.current = null;
      const scene = live();
      if (!scene) return;
      scene.finger(null);
      if (held.moved) {
        if (inPot(held.at)) cast(scene);
        else clear(scene);
      } else if (held.last) pick(scene, scene.show.chosen.at(-1)!);
    },
    onPointerCancel: drop,
    onLostPointerCapture: drop,
  };
  /** Whether this click ends a press, which has chosen its stone already. */
  const ends = (event: { detail: number }) => !!event.detail && pressed.current;
  return { handlers, ends };
}

/** Spelling on a keyboard, wherever on the page the focus is. */
function useTyping({ stage, live, pick, cast, clear }: Spelling) {
  /** The letters lit were typed, so Enter casts them and presses no button. */
  const typed = useRef(false);
  const type = useEffectEvent((event: KeyboardEvent) => {
    const { key, target } = event;
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing)
      return;
    const at = target instanceof Element ? target : document.body;
    if (at.closest('input, textarea, select, [contenteditable]')) return;
    const dialog = at.closest('[role=dialog], [role=alertdialog]');
    if (dialog && !dialog.contains(stage.frame.current)) return;
    const scene = live();
    if (!scene || event.repeat) return;
    const { letters, chosen } = scene.show;
    if (/^[a-z]$/i.test(key)) {
      const stone = letters.findIndex(
        (letter, i) => letter === key.toLowerCase() && !chosen.includes(i),
      );
      if (stone < 0) return;
      typed.current = true;
      pick(scene, stone);
      return;
    }
    if (!chosen.length) return;
    if (key === 'Backspace') pick(scene, chosen.at(-1)!);
    else if (key === 'Escape') clear(scene);
    else if (
      key === 'Enter' &&
      (typed.current || !at.closest('button, a, [role=button]'))
    )
      cast(scene);
    else return;
    event.preventDefault();
    // A dialog around the board, as at a table, closes on any Escape it hears.
    event.stopPropagation();
  });
  useEffect(() => {
    // Before anything on the page.
    const listen = (event: KeyboardEvent) => type(event);
    window.addEventListener('keydown', listen, true);
    return () => window.removeEventListener('keydown', listen, true);
  }, []);
  /** A letter was chosen by its button. */
  return () => {
    typed.current = false;
  };
}

/** Where a round control lies over the scene, at least 44px across. */
function place(view: View, at: Point, across: number) {
  const [left, top] = onPage(view, at);
  const size = Math.max(44, across * view.scale);
  return { left, top, width: size, height: size };
}

/**
 * Spellcaster: the scene is one drawing, and real buttons lie over its stones
 * for the keyboard, a screen reader and a finger that taps.
 */
export function SpellPlayer(props: Props) {
  const { board, state } = props;
  const spelling = useSpelling(props);
  const { stage, letters, chosen, live, pick, cast, shuffle } = spelling;
  const { handlers, ends } = useStroke(spelling);
  const touched = useTyping(spelling);
  const { scene: _, ...framed } = stage;
  const { view } = stage;
  const act = (action: (scene: Cauldron) => void) => {
    const scene = live();
    if (scene) action(scene);
  };
  return (
    <div className="spell-board">
      <SpellRead board={board} state={state} />
      <SceneFrame
        {...framed}
        {...handlers}
        onContextMenu={(event) => event.preventDefault()}
      >
        {view && (
          <>
            {letters.map((letter, i) => (
              <button
                key={i}
                type="button"
                className="spell-stone"
                style={place(
                  view,
                  view.table.stones[i],
                  view.table.reach * 2 - 4,
                )}
                aria-label={`Letter ${letter.toUpperCase()}`}
                aria-pressed={chosen.includes(i)}
                aria-disabled={props.disabled || undefined}
                onClick={(event) => {
                  if (ends(event)) return;
                  touched();
                  act((scene) => void pick(scene, i));
                }}
              />
            ))}
            <button
              type="button"
              className="spell-stone"
              style={place(view, SHUFFLE, BUTTON)}
              aria-label="Shuffle the letters"
              aria-disabled={!!chosen.length || props.disabled || undefined}
              onClick={() => act(shuffle)}
            />
            <button
              type="button"
              className="spell-stone"
              style={place(view, ENTER, BUTTON)}
              aria-label="Enter: cast the word"
              aria-disabled={!chosen.length || props.disabled || undefined}
              onClick={() => act(cast)}
            />
          </>
        )}
      </SceneFrame>
    </div>
  );
}

/** The verse and the crossword in words. */
function SpellRead({ board, state }: { board: SpellView; state: SpellPlay }) {
  const { verse, words } = readBoard(board, state.placed);
  return (
    <div className="sr-only">
      <h3>The spell</h3>
      {verse.map((line, i) => (
        <p key={i}>{line}</p>
      ))}
      <h3>The words</h3>
      <ol>
        {words.map((word, i) => (
          <li key={i}>{word}</li>
        ))}
      </ol>
    </div>
  );
}

/**
 * Spellcaster given up: the fire dies and every word that was missing shows.
 * `answer` has all its words; `live` plays it, and not `live` shows how it
 * ends.
 */
export function SpellGivenUp({
  board,
  state,
  answer: whole,
  live,
  onEnded,
}: {
  board: SpellView;
  state: SpellPlay;
  answer?: SpellPlay;
  live: boolean;
  onEnded: () => void;
}) {
  const { placed } = state;
  const answer = whole?.placed as readonly string[] | undefined;
  const over = !live && answer;
  const { scene, ...framed } = useScene(
    board,
    () => ({
      letters: orders.get(board) ?? board.letters.split(''),
      words: over ? [...answer] : [...placed],
      gave: new Set(over ? answer.flatMap((_, i) => (placed[i] ? [] : i)) : []),
      dead: !!over,
    }),
    (made) => {
      if (live && answer) made.giveUp(answer, onEnded);
    },
  );
  // Skipped, or the answer came after the board: straight to the end.
  useEffect(() => {
    const made = scene.current;
    if (live || !answer || !made) return;
    if (made.show.dead) {
      if (made.ending) made.settle();
    } else {
      made.giveUp(answer, () => {});
      made.settle();
    }
  }, [scene, live, answer]);
  return (
    <div className="spell-board">
      <SpellRead board={board} state={whole ?? state} />
      <SceneFrame {...framed} />
    </div>
  );
}
