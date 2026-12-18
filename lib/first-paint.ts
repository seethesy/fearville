// The script that runs before the first paint of every document (inline at
// the top of <body>, app/layout.tsx). It decides how this document opens and
// marks <html> for app/styles/motion.css, so nothing flashes before the
// animation starts:
//
// - data-first-open="ember": the first open of this session (this tab's
//   lifetime, or one launch of the iOS app; sessionStorage is per tab and
//   survives reloads). components/opening-motion.tsx draws and ends it.
// - data-first-open="reopen": a later open in the same session (a reload, or
//   an address typed or opened from outside the app): a short fade.
// - data-page-enter="fade" | "slide-in" | "slide-back": a link in the app
//   left a note (lib/page-motion.ts) that this page opens with that change.
//
// Nothing under Reduce motion (the system setting, the account setting this
// browser remembers, or animations switched off for tests), when the page
// opens in a background tab, or on a back or forward step, which the browser
// draws itself. Every mark ends by itself in CSS if the app's JavaScript
// never runs.
import { MOTION_OFF_KEY } from './motion.ts';
import { PAGE_CHANGE_KEY, PAGE_CHANGE_LIFE } from './page-motion.ts';

/** sessionStorage: this session has opened the app. */
export const OPENED_KEY = 'fearville-opened';
/** localStorage: the account's Reduce motion setting, remembered here so the
    first paint knows it before the account loads ("on" or "off"). */
export const REDUCE_MOTION_KEY = 'fearville-reduce-motion';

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
    var first = !session.getItem(${JSON.stringify(OPENED_KEY)});
    session.setItem(${JSON.stringify(OPENED_KEY)}, '1');
    var reduce =
      (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ||
      local.getItem(${JSON.stringify(MOTION_OFF_KEY)}) === 'off' ||
      local.getItem(${JSON.stringify(REDUCE_MOTION_KEY)}) === 'on';
    if (reduce || document.visibilityState === 'hidden') return;
    if (first) { root.setAttribute('data-first-open', 'ember'); return; }
    var entry = performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
    var type = entry ? entry.type : 'navigate';
    if (type === 'back_forward') return;
    if (
      type === 'navigate' && note && note.path === location.pathname &&
      Date.now() - note.at < ${PAGE_CHANGE_LIFE} &&
      (note.kind === 'fade' || note.kind === 'slide-in' || note.kind === 'slide-back')
    ) { root.setAttribute('data-page-enter', note.kind); return; }
    var inApp = false;
    try { inApp = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch (e) { inApp = false; }
    if (type === 'reload' || !inApp) root.setAttribute('data-first-open', 'reopen');
  } catch (e) {
    /* No storage: the page opens without an animation. */
  }
})();`;
