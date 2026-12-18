// The script that runs before the first paint of every document (inline at
// the top of <body>, app/layout.tsx). It decides how this document opens and
// marks <html> for app/styles/motion.css, so nothing flashes before the
// animation starts: data-page-enter="fade" | "slide-in" | "slide-back" when a
// link in the app left a note (lib/page-motion.ts) that this page opens with
// that change. components/opening-motion.tsx plays it once the page shows.
//
// Nothing under Reduce motion (the system setting or animations switched off
// for tests), when the page opens in a background tab, or on a back or
// forward step, which the browser draws itself. The mark ends by itself in
// CSS if the app's JavaScript never runs.
import { MOTION_OFF_KEY } from './motion.ts';
import { PAGE_CHANGE_KEY, PAGE_CHANGE_LIFE } from './page-motion.ts';

export const FIRST_PAINT_SCRIPT = `(function () {
  try {
    var root = document.documentElement;
    var session = window.sessionStorage;
    var local = window.localStorage;
    var note = null;
    var raw = session.getItem(${JSON.stringify(PAGE_CHANGE_KEY)});
    if (raw) {
      session.removeItem(${JSON.stringify(PAGE_CHANGE_KEY)});
      try { note = JSON.parse(raw); } catch (e) { note = null; }
    }
    var reduce =
      (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ||
      local.getItem(${JSON.stringify(MOTION_OFF_KEY)}) === 'off';
    if (reduce || document.visibilityState === 'hidden') return;
    var entry = performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
    var type = entry ? entry.type : 'navigate';
    if (type === 'back_forward') return;
    if (
      type === 'navigate' && note && note.path === location.pathname &&
      Date.now() - note.at < ${PAGE_CHANGE_LIFE} &&
      (note.kind === 'fade' || note.kind === 'slide-in' || note.kind === 'slide-back')
    ) root.setAttribute('data-page-enter', note.kind);
  } catch (e) {
    /* No storage: the page opens without an animation. */
  }
})();`;
