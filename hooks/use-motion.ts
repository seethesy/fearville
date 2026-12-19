'use client';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  catchingUp,
  claimMoment,
  markMomentSeen,
  prefersReducedMotion,
} from '@/lib/motion';

function subscribe(onChange: () => void) {
  const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  media?.addEventListener('change', onChange);
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'data-reduced-motion'],
  });
  return () => {
    media?.removeEventListener('change', onChange);
    observer.disconnect();
  };
}

/**
 * True when the viewer wants less motion (Reduce motion, the system
 * setting, or animations switched off). Render the end state at once.
 */
export function useReducedMotion() {
  return useSyncExternalStore(subscribe, prefersReducedMotion, () => false);
}

/**
 * Plays an announcement once for the event `key` names.
 *
 * `key` identifies the event (for example `dawn:<table>:<night>`); null
 * means no event. The first key seen once `ready` is true is treated as
 * already past: a load, reload or reconnect into a moment shows its end
 * state. A later, different key plays only if this tab has never played it,
 * so a Storyteller's rewind back to an earlier event does not replay it.
 * A key that changes while the page is hidden or catching up after a
 * reconnect (`catchingUp()` in lib/motion.ts) is treated as past too.
 * Pass `ready` false while the data is still loading, and while a change is
 * known to come from a rewind.
 *
 * Returns the key that is playing (or null) and a function that ends it;
 * call it when the animation finishes or the viewer taps to skip.
 */
export function useMoment(
  key: string | null | undefined,
  ready = true,
): [string | null, () => void] {
  const baseline = useRef<{ key: string | null } | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  useEffect(() => {
    if (!ready) return;
    const current = key ?? null;
    if (!baseline.current) {
      baseline.current = { key: current };
      if (current) markMomentSeen(current);
      return;
    }
    if (current === baseline.current.key) return;
    baseline.current = { key: current };
    if (current && catchingUp()) {
      markMomentSeen(current);
      return;
    }
    if (!current || !claimMoment(current)) return;
    // Start on the next frame, so the moment begins from its first state.
    const frame = requestAnimationFrame(() => setPlaying(current));
    return () => cancelAnimationFrame(frame);
  }, [key, ready]);
  const end = useCallback(() => setPlaying(null), []);
  return [playing, end];
}
