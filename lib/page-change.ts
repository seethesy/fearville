// Changing pages without a new document, so what plays goes on playing.
//
// The app's own pages (IN_PLACE) open in the document already loaded: a
// plain press on a link to one, or goTo(), hands the change to the
// framework's router. Everything else loads in full: other paths, signing in
// and out, other sites, new tabs, and any change while the router is not
// there. A change in place that fails, or shows no page within CHANGE_LIMIT,
// becomes a full load of the same address, once: the router puts no limit on
// how long it waits for an answer.
//
// The router asks the server on every change (next.config.ts keeps no page
// answers), and the server names its build in the answer. An answer from
// another build makes the router load the page in full, so nobody stays on
// old code.
//
// components/page-changes.tsx installs this in the root layout.

/** The pages that open in place. Sign-in, /staging and /api stay full loads. */
const IN_PLACE = new Set([
  '/',
  '/puzzles',
  '/friends',
  '/rules',
  '/rules/advanced',
  '/account',
  '/table',
  '/stats',
  '/profile',
  '/wallet',
  '/shop',
  '/privacy',
  '/terms',
  '/support',
  '/delete-account',
]);

/** How long a change in place may take before the page loads in full. */
export const CHANGE_LIMIT = 5000;

/** A page that crashes this soon after opening in place loads in full. */
const CRASH_WINDOW = 3000;

/** A second press this soon after the page opened is a double tap. */
const DOUBLE_TAP = 400;

export type PageChanger = {
  /** Opens another page through the framework's router. */
  open: (href: string) => void;
  /** Opens the page on screen again, from its address. */
  again: () => void;
};
export type Arrival = 'link' | 'history';

let changer: PageChanger | null = null;
let shownPath = '';
let shownSearch = '';
let waiting: { href: string; how: Arrival; timer: number } | null = null;
let arrivedAt = -Infinity;
let arrivals = 0;

/** Whether a link to `url` changes the page in place. */
export function opensInPlace(url: URL, origin: string) {
  return url.origin === origin && IN_PLACE.has(url.pathname);
}

function stopWaiting() {
  if (waiting) window.clearTimeout(waiting.timer);
  waiting = null;
}

/** Wait for `href` to show. The newest change replaces an earlier one. */
function waitFor(href: string, how: Arrival) {
  stopWaiting();
  waiting = {
    href,
    how,
    timer: window.setTimeout(loadInFull, CHANGE_LIMIT),
  };
}

/** The change that is under way, as a full load. */
function loadInFull() {
  if (!waiting) return;
  const { href, how } = waiting;
  stopWaiting();
  // A step through history has already moved the address.
  if (how === 'history') window.location.reload();
  else window.location.assign(href);
}

/**
 * Go to a page of the app. Use this, not `location.assign`, wherever code
 * moves the viewer on. Signing in or out needs a full load, so it keeps
 * `location.assign`.
 */
export function goTo(path: string) {
  const url = new URL(path, window.location.href);
  if (!changer || !opensInPlace(url, window.location.origin)) {
    window.location.assign(url.href);
    return;
  }
  // The same press again, while its page is on the way.
  if (waiting?.how === 'link' && waiting.href === url.href) return;
  if (url.pathname !== shownPath) {
    waitFor(url.href, 'link');
    changer.open(url.pathname + url.search + url.hash);
    return;
  }
  // The page on screen, perhaps at another address: nothing to ask the
  // server for. Writing history also makes the router drop a change it has
  // under way.
  if (url.href !== window.location.href)
    window.history.pushState(null, '', url.href);
  else if (waiting) window.history.replaceState(null, '', url.href);
  else if (performance.now() - arrivedAt < DOUBLE_TAP) return;
  stopWaiting();
  openAgain('link');
}

/** The viewer has pressed on to another page, which has not shown yet. */
export function changingPage() {
  return waiting !== null;
}

/**
 * `goTo` for code that waits for an answer first. Take it before the wait: it
 * moves the viewer only if they are still on this page and going nowhere else.
 */
export function goFromHere() {
  const from = arrivals;
  return (path: string) => {
    if (from === arrivals && !changingPage()) goTo(path);
  };
}

function openAgain(how: Arrival) {
  waiting = { href: window.location.href, how, timer: 0 };
  changer?.again();
}

/**
 * Change the address of the page on screen, which already shows it. Not while
 * another page is on its way: the router drops a change under way when
 * history is written, and the address may already be the new page's.
 */
export function keepAddress(href: string | URL, state: unknown = null) {
  if (changingPage()) return;
  window.history.replaceState(state, '', href);
  shownSearch = window.location.search;
}

/**
 * Give what the page now shows an address of its own, for Back. The viewer
 * asked for it, so it replaces a change under way.
 */
export function addAddress(href: string | URL, state: unknown = null) {
  stopWaiting();
  window.history.pushState(state, '', href);
  shownSearch = window.location.search;
}

/** The page at `path` is on screen: ends the wait and says how it came. */
export function pageShown(path: string): Arrival {
  shownPath = path;
  shownSearch = window.location.search;
  arrivedAt = performance.now();
  arrivals++;
  const how = waiting?.how ?? 'link';
  // An earlier change can still land after a newer press; the newer goes on.
  if (waiting && new URL(waiting.href).pathname === path) stopWaiting();
  return how;
}

/**
 * The page on screen crashed. One that has only just opened in place is
 * loaded in full, which cures a missing file of an older build; a full load
 * that crashes again shows the error page. After a crash every change loads
 * in full.
 */
export function pageCrashed() {
  const fresh =
    !!changer && (!!waiting || performance.now() - arrivedAt < CRASH_WINDOW);
  changer = null;
  stopWaiting();
  if (fresh) window.location.reload();
}

/** Links pressed in this document. Runs after the link's own handlers. */
function followLink(event: MouseEvent) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    !(event.target instanceof Element)
  )
    return;
  const link = event.target.closest<HTMLAnchorElement>('a[href]');
  if (!link || (link.target && link.target !== '_self') || link.download)
    return;
  const url = new URL(link.href, window.location.href);
  if (!changer || !opensInPlace(url, window.location.origin)) return;
  // A link to a place on this page is the browser's.
  if (
    link.hash &&
    url.pathname === window.location.pathname &&
    url.search === window.location.search
  )
    return;
  event.preventDefault();
  goTo(url.href);
}

// Each page draws its own navigation, so a page that shows while the mouse
// button is down replaces the link under it, and the browser then makes no
// click. The press goes to the link now in the same place.
let pressed: HTMLAnchorElement | null = null;
function pressLink(event: PointerEvent) {
  pressed =
    event.pointerType === 'mouse' &&
    event.button === 0 &&
    event.target instanceof Element
      ? event.target.closest<HTMLAnchorElement>('a[href]')
      : null;
}
function releaseLink(event: PointerEvent) {
  const from = pressed;
  pressed = null;
  if (!from || from.isConnected || !(event.target instanceof Element)) return;
  const link = event.target.closest<HTMLAnchorElement>('a[href]');
  if (link?.href !== from.href) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  link.click();
}

function followHistory() {
  const path = window.location.pathname;
  if (path !== shownPath) {
    waitFor(window.location.href, 'history');
    return;
  }
  stopWaiting();
  // A page reads its address as it opens, so one that a step gives another
  // address opens again. The Puzzle Room follows its own steps.
  if (window.location.search === shownSearch || path === '/puzzles') return;
  openAgain('history');
}

/** Starts changing pages in place; returns what stops it. */
export function installPageChanges(using: PageChanger) {
  changer = using;
  shownPath = window.location.pathname;
  shownSearch = window.location.search;
  document.addEventListener('click', followLink);
  document.addEventListener('pointerdown', pressLink, true);
  document.addEventListener('pointerup', releaseLink, true);
  window.addEventListener('popstate', followHistory);
  // A document the browser keeps for Back must not wake up and leave.
  window.addEventListener('pagehide', stopWaiting);
  return () => {
    changer = null;
    stopWaiting();
    document.removeEventListener('click', followLink);
    document.removeEventListener('pointerdown', pressLink, true);
    document.removeEventListener('pointerup', releaseLink, true);
    window.removeEventListener('popstate', followHistory);
    window.removeEventListener('pagehide', stopWaiting);
  };
}
