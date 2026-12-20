'use client';
/* oxlint-disable next/no-img-element -- Local supplied logo, shared with favicon. */
import { useEffect, useRef, type CSSProperties } from 'react';
import { useAccount } from '@/components/hub/account-context';
import { useReducedMotion } from '@/hooks/use-motion';
import { EASE, MOTION } from '@/lib/motion';
import { REDUCE_MOTION_KEY } from '@/lib/first-paint';
import {
  enterPage,
  focusPage,
  pageMotionLength,
  type PageMotion,
} from '@/lib/page-motion';
import { playSound, type SoundHandle } from '@/components/hub/sound';

const LOGO = '/fearville-logo.png';
const WORD = 'Fearville'.split('');
/** When the lockup leaves for the page's own mark (motion.css keeps the same). */
const LEAVE_AT = 1600;
const FLIGHT = 560;

/** The largest Fearville logo the page shows on screen, outside `overlay`. */
function pageLogo(overlay: HTMLElement) {
  let best: { el: HTMLElement; area: number } | null = null;
  for (const el of document.querySelectorAll<HTMLElement>(
    `img[src="${LOGO}"]`,
  )) {
    if (overlay.contains(el)) continue;
    const box = el.getBoundingClientRect();
    const area = box.width * box.height;
    const shown =
      area > 0 &&
      box.bottom > 0 &&
      box.top < window.innerHeight &&
      getComputedStyle(el).visibility !== 'hidden';
    if (shown && (!best || area > best.area)) best = { el, area };
  }
  return best?.el ?? null;
}

/**
 * How a document opens, as the first-paint script (lib/first-paint.ts)
 * marked it: Ember on the first open of a session, a short fade on a later
 * open, or the page change a link asked for. Ember draws the logo and the
 * wordmark over the page while the page loads underneath; a tap or a key
 * ends it at once, and the lockup lands on the page's own logo where one is
 * on screen. With no JavaScript the CSS ends every mark by itself.
 */
export function OpeningMotion() {
  const overlay = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const { state, preferences } = useAccount();

  // Remember the account's Reduce motion for the next first paint.
  useEffect(() => {
    if (!state) return;
    try {
      localStorage.setItem(
        REDUCE_MOTION_KEY,
        preferences.reducedMotion ? 'on' : 'off',
      );
    } catch {
      /* The next first paint learns it from the account. */
    }
  }, [state, preferences.reducedMotion]);

  // A page change or a later open. The page renders once the account has
  // loaded, which can be after the first paint: the change plays on the page
  // when it appears (within two seconds), and focus moves to its heading
  // unless the viewer has already moved it.
  useEffect(() => {
    const root = document.documentElement;
    const enter = root.dataset.pageEnter as PageMotion | undefined;
    const timers: number[] = [];
    let frame = 0;
    if (enter) {
      // The page that arrives knocks; the one that left did not.
      playSound('page.change');
      const start = performance.now();
      const shownAtFirst = !!document.querySelector('#main-content h1');
      const find = () => {
        const main = document.getElementById('main-content');
        const heading = main?.querySelector<HTMLElement>('h1');
        if (!main || !heading) {
          if (performance.now() - start < 2000)
            frame = requestAnimationFrame(find);
          else root.removeAttribute('data-page-enter');
          return;
        }
        if (shownAtFirst) {
          // The first paint already started it (motion.css).
          timers.push(
            window.setTimeout(
              () => root.removeAttribute('data-page-enter'),
              pageMotionLength(enter) + 100,
            ),
          );
        } else {
          root.removeAttribute('data-page-enter');
          enterPage(main, enter);
        }
        if (document.activeElement === document.body) focusPage(main, heading);
      };
      find();
    }
    if (root.dataset.firstOpen === 'reopen')
      timers.push(
        window.setTimeout(
          () => root.removeAttribute('data-first-open'),
          MOTION.reopenFade + 100,
        ),
      );
    return () => {
      cancelAnimationFrame(frame);
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  // Ember.
  useEffect(() => {
    const root = document.documentElement;
    const layer = overlay.current;
    if (root.dataset.firstOpen !== 'ember' || !layer) return;
    let flight: Animation | null = null;
    let timer = 0;
    let organ: SoundHandle | null = null;
    // A tap or a key ends the Ember and its organ.
    const skip = () => {
      organ?.stop();
      end();
    };
    const end = () => {
      if (root.dataset.firstOpen === 'ember')
        root.removeAttribute('data-first-open');
      flight?.cancel();
      window.clearTimeout(timer);
      layer.removeEventListener('click', skip);
      layer.removeEventListener('animationend', finished);
      window.removeEventListener('keydown', skip, true);
    };
    const finished = (event: AnimationEvent) => {
      if (event.target === layer) end();
    };
    if (reduced) {
      end();
      return;
    }
    // The organ lasts as long as the Ember; before the browser allows sound
    // (most first opens) the Ember plays without it.
    organ = playSound('app.open');
    layer.addEventListener('click', skip);
    window.addEventListener('keydown', skip, true);
    layer.addEventListener('animationend', finished);
    // Land the logo on the page's own, if the page shows one by then.
    const elapsed = Number(layer.getAnimations()[0]?.currentTime ?? 0);
    const fly = () => {
      const logo = layer.querySelector<HTMLElement>('.first-open-logo');
      const target = pageLogo(layer);
      if (!logo || !target || typeof logo.animate !== 'function') return;
      const from = logo.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      const dx = to.left + to.width / 2 - (from.left + from.width / 2);
      const dy = to.top + to.height / 2 - (from.top + from.height / 2);
      flight = logo.animate(
        [
          { transform: 'none', opacity: 1 },
          {
            transform: `translate(${dx}px, ${dy}px) scale(${to.width / from.width})`,
            opacity: 1,
          },
        ],
        { duration: FLIGHT, easing: EASE.inOut, fill: 'forwards' },
      );
      flight.onfinish = end;
    };
    timer = window.setTimeout(fly, Math.max(0, LEAVE_AT - elapsed));
    return end;
  }, [reduced]);

  return (
    <div className="first-open" ref={overlay} aria-hidden="true">
      <div className="first-open-bg" />
      <div className="first-open-glow" />
      <div className="first-open-lock">
        <img className="first-open-logo" src={LOGO} alt="" />
        <div className="first-open-word">
          {WORD.map((letter, i) => (
            <span key={i} style={{ '--i': i } as CSSProperties}>
              {letter}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
