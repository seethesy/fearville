'use client';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';
import { moveSky, SKY_RETURN } from '@/components/sky-moves';
import { NIGHT_SKIPPED } from '@/lib/game/dawn-news';
import { MOTION } from '@/lib/motion';
import type { TitleMoment } from './moment-keys.ts';
import { useMomentSound, useSkipKey } from './moment-parts.ts';
import { titleSound } from './sound-keys.ts';

const root = () => document.documentElement;

/** The page over the scene is out of sight while the sky turns
 * (app/styles/motion.css), from the first frame of the new phase. */
export function useClearedPage(cleared: boolean) {
  useLayoutEffect(() => {
    if (!cleared) return;
    root().dataset.sky = 'clear';
    return () => {
      delete root().dataset.sky;
    };
  }, [cleared]);
}

/** The pictures the next change of sky shows. */
const NEXT_SKY = {
  night: ['day-sky', 'day-town'],
  day: ['night'],
} as const;

/** Has the next sky's picture here before it is needed, once the table has
 * settled, so the sun never rises over an empty town. */
export function useNextSky(kind: TitleMoment['kind'] | undefined) {
  useEffect(() => {
    if (!kind) return;
    const settled = window.setTimeout(() => {
      for (const file of NEXT_SKY[kind === 'night' ? 'night' : 'day'])
        new Image().src = `/scenes/${file}.webp`;
    }, 4000);
    return () => window.clearTimeout(settled);
  }, [kind]);
}

/** Bats crossing as the night falls: top and width in picture pixels, when
 * each sets off, for how long, and how far it climbs. */
const BATS = [
  [92, 60, 0, 1500, -30],
  [150, 38, 160, 1650, -62],
  [120, 78, 330, 1500, 18],
  [205, 30, 420, 1500, -40],
  [174, 50, 640, 1400, -18],
  [240, 34, 760, 1300, -52],
] as const;

/** The words on the page that already say `name`: the phase's title at
 * night, the day beside the code by day. */
function titleOnPage(name: string) {
  return [
    ...document.querySelectorAll<HTMLElement>(
      '.phase-band :is(h1, .phase-day)',
    ),
  ].find((el) => el.textContent?.trim() === name);
}

/** From the big name to the same words on the page. */
function flight(name: HTMLElement, title: HTMLElement) {
  const words = document.createRange();
  words.selectNodeContents(title.lastChild ?? title);
  const from = name.getBoundingClientRect();
  const to = words.getBoundingClientRect();
  const size = (el: Element) => parseFloat(getComputedStyle(el).fontSize);
  const x = to.left + to.width / 2 - from.left - from.width / 2;
  const y = to.top + to.height / 2 - from.top - from.height / 2;
  return `translate(${x}px, ${y}px) scale(${size(title) / size(name)})`;
}

/**
 * Night falls or the sun rises, inside the scene itself: the page clears,
 * the sky turns, the name of the night or day lands and then flies to the
 * page's title as the page comes back. The page under it is already the new
 * phase's. A tap or a key ends it on its last frame; under Reduce motion it
 * never shows (its sound still plays).
 */
export function SkyChange({
  moment,
  reduced,
  speaker,
  onEnd,
}: {
  moment: TitleMoment;
  reduced: boolean;
  speaker: boolean;
  onEnd: () => void;
}) {
  const { kind } = moment;
  const night = kind === 'night';
  const name = `${night ? 'Night' : 'Day'} ${moment.number}`;
  const words = useRef<HTMLSpanElement>(null);
  const cover = useRef<HTMLSpanElement>(null);
  const stopSound = useMomentSound(speaker, () => [
    { event: titleSound(moment), occurrence: moment.key, at: 0 },
  ]);
  const skip = useCallback(() => {
    stopSound();
    onEnd();
  }, [stopSound, onEnd]);
  useSkipKey(skip);

  useLayoutEffect(() => {
    const scene = document.querySelector<HTMLElement>('.table-shell > .scene');
    if (reduced || !scene) return;
    const moving = moveSky(scene, kind);
    const timers: number[] = [];
    const at = (ms: number, run: () => void) =>
      timers.push(window.setTimeout(run, ms));
    const over = SKY_RETURN[kind];
    // Where the whole picture is not on screen (one of the table's other
    // pages, or a page scrolled down) it is put there behind the dark.
    const strip = 'strip' in scene.dataset;
    const behindDark = (from: number, change: () => void) => {
      const dark = [
        { opacity: 0 },
        { opacity: 1, offset: 0.4 },
        { opacity: 1, offset: 0.5 },
        { opacity: 0 },
      ];
      if (cover.current)
        moving.push(
          cover.current.animate(dark, { delay: from, duration: 600 }),
        );
      at(from + 270, change);
    };
    if (strip) {
      behindDark(0, () => {
        root().dataset.skyOpen = '';
      });
      behindDark(over - 270, () => {
        delete root().dataset.skyOpen;
      });
    }
    // Asking how far a page is scrolled lays the whole new page out, so it
    // waits until the change itself is on its way.
    else
      at(0, () => {
        if (window.scrollY > 4) behindDark(0, () => window.scrollTo(0, 0));
      });
    // The page comes back; the words on it wait for the big ones to land.
    at(over, () => {
      root().dataset.sky = 'back';
      const [line, big] = [...(words.current?.children ?? [])] as HTMLElement[];
      if (!line || !big) return;
      const title = titleOnPage(name);
      const go = (el: Element, frames: Keyframe[], ms: number, easing = '') =>
        moving.push(
          el.animate(frames, {
            duration: ms,
            easing: easing || 'linear',
            fill: 'both',
          }),
        );
      go(line, [{ opacity: 1 }, { opacity: 0 }], 200);
      if (!title) {
        go(
          big,
          [
            { opacity: 1, transform: 'none' },
            { opacity: 0, transform: 'translateY(-26px)' },
          ],
          300,
          'ease-in',
        );
        return;
      }
      go(
        big,
        [{ transform: 'none' }, { transform: flight(big, title) }],
        430,
        'cubic-bezier(.6,0,.3,1)',
      );
      go(title, [{ opacity: 0 }, { opacity: 0 }], MOTION.sunrise);
    });
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      moving.forEach((move) => move.cancel());
      delete root().dataset.skyOpen;
    };
  }, [kind, name, reduced]);

  useEffect(() => {
    if (reduced) {
      onEnd();
      return;
    }
    const length = night ? MOTION.nightfall : MOTION.sunrise;
    const done = setTimeout(onEnd, length);
    return () => clearTimeout(done);
  }, [night, reduced, onEnd]);

  if (reduced) return null;
  return createPortal(
    // The page's title names the phase for assistive technology; this is
    // its picture, skipped with a tap anywhere or a key.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      className={`moment-overlay sky-change is-${kind}`}
      data-testid="title-card"
      aria-hidden="true"
      onClick={skip}
    >
      <span className="sky-cover" ref={cover} />
      {night &&
        BATS.map(([top, width, late, length, climb]) => (
          <span
            key={top}
            className="sky-bat"
            style={
              {
                '--y': top,
                '--w': width,
                '--climb': climb,
                animationDelay: `${late}ms`,
                animationDuration: `${length}ms`,
              } as CSSProperties
            }
          >
            <svg viewBox="0 0 60 30">
              <path d="M30 9l3-5 1 5q3 1 4 4Q46 2 60 3q-7 5-7 13-6-4-9 1-4-3-7 1-2 7-7 11-5-4-7-11-3-4-7-1-3-5-9-1Q7 8 0 3q14-1 22 10 1-3 4-4l1-5z" />
            </svg>
          </span>
        ))}
      <span className="sky-words" ref={words}>
        <span className="sky-line">
          {night ? 'Night falls' : moment.skipped ? NIGHT_SKIPPED : 'Dawn'}
        </span>
        <span className="sky-name">{name}</span>
      </span>
    </div>,
    document.body,
  );
}
