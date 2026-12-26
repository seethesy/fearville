'use client';
/* oxlint-disable next/no-img-element -- Local drawn art. */
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  type PointerEvent,
} from 'react';
import { playSound } from '@/components/hub/sound';
import { LEVELS, isLevel, type Level } from '@/lib/rite/levels';

const HIGHEST = LEVELS[LEVELS.length - 1];
/** How far along the bar a level stands, as a percentage. */
const along = (level: number) => ((level - 1) / (HIGHEST - 1)) * 100;

/**
 * The Difficulty Level: ten positions on one bar, set by a drag, a tap or the
 * keyboard. The range input is what the keyboard and a screen reader use; the
 * finger and the mouse are followed here, since an iPhone's own range ignores
 * a tap on its bar. A new level plays its own sound once the finger or the
 * key lets go, so a drag or a held key across several plays the last alone.
 */
export function LevelSlider({
  level,
  onChange,
  disabled = false,
}: {
  level: Level;
  onChange: (level: Level) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  /** The level when the finger or the held key went down; null at rest. */
  const from = useRef<Level | null>(null);
  const now = useRef(level);
  useEffect(() => {
    now.current = level;
  }, [level]);

  const set = useCallback(
    (next: number) => {
      if (!isLevel(next) || next === now.current) return;
      now.current = next;
      onChange(next);
      if (from.current === null) sound(next);
    },
    [onChange],
  );
  const settle = () => {
    const started = from.current;
    from.current = null;
    if (started !== null && started !== now.current) sound(now.current);
  };
  const follow = (event: PointerEvent) => {
    const { left, width } = bar.current!.getBoundingClientRect();
    const part = Math.min(1, Math.max(0, (event.clientX - left) / width));
    set(1 + Math.round(part * (HIGHEST - 1)));
  };

  return (
    <div className="level-slider" data-level={level}>
      <div className="level-slider-head">
        <label htmlFor={id}>Difficulty Level</label>
        <b className="figure" aria-hidden="true">
          {level}
        </b>
      </div>
      <div
        className="level-slider-touch"
        role="presentation"
        onPointerDown={(event) => {
          if (disabled || !event.isPrimary || event.button) return;
          from.current = now.current;
          event.currentTarget.setPointerCapture(event.pointerId);
          input.current?.focus({ preventScroll: true });
          follow(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId))
            follow(event);
        }}
        onPointerUp={settle}
        // The finger turned out to scroll the page: the level stays as it was.
        onPointerCancel={() => {
          if (from.current !== null) set(from.current);
          from.current = null;
        }}
        // The input keeps the focus it was given.
        onMouseDown={(event) => event.preventDefault()}
      >
        <div className="level-slider-bar" ref={bar}>
          <span
            className="level-slider-fill"
            style={{
              clipPath: `inset(0 ${100 - along(level)}% 0 0 round 99px)`,
            }}
          />
          {LEVELS.slice(1, -1).map((mark) => (
            <span
              key={mark}
              className="level-slider-mark"
              data-lit={mark < level || undefined}
              style={{ left: `${along(mark)}%` }}
            />
          ))}
          <input
            ref={input}
            id={id}
            type="range"
            min={1}
            max={HIGHEST}
            step={1}
            value={level}
            disabled={disabled}
            aria-valuetext={`${level} of ${HIGHEST}`}
            onChange={(event) => set(Number(event.target.value))}
            onKeyDown={(event) => {
              if (event.repeat) from.current ??= now.current;
            }}
            onKeyUp={settle}
            onBlur={settle}
          />
          <span
            className="level-slider-marker"
            hidden={level === HIGHEST}
            style={{ left: `${along(level)}%` }}
          />
          <img
            className="level-slider-jack"
            src="/puzzle-room/jack-o-lantern.webp"
            alt=""
            width={138}
            height={144}
            draggable={false}
            hidden={level < HIGHEST}
          />
        </div>
      </div>
    </div>
  );
}

function sound(level: Level) {
  playSound('puzzle.level', undefined, { variant: level, replace: true });
}
