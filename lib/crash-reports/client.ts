// Crash reports from this browser: an error nothing caught, a promise
// rejection nothing handled, and an error that put the error page up
// (app/error.tsx, app/global-error.tsx) each send one report to Sentry, and so
// does the app shell's word that iOS stopped the page before this one. What a
// report holds is decided in ./error.ts and ./sentry.ts; nothing else is sent.
import { isNativeShell, NATIVE_EVENT } from '../native/bridge.ts';
import { CRASH_CONFIG_META, parseCrashConfig } from './config.ts';
import { deviceOf } from './device.ts';
import { crashError, type CrashError } from './error.ts';
import type { CrashReport } from './sentry.ts';

/** A page that keeps failing stops reporting after this many. */
const REPORTS_PER_PAGE_LOAD = 10;

// Read while the document is whole: the global error page replaces all of it.
const config =
  typeof document === 'undefined'
    ? null
    : parseCrashConfig(
        document
          .querySelector(`meta[name="${CRASH_CONFIG_META}"]`)
          ?.getAttribute('content'),
      );

let table: CrashReport['table'];
let reports = 0;
const reported = new WeakSet<object>();

/** Remembers which table this page shows, for a crash while drawing it. */
export function noteTable(code: string, phase: string) {
  table = { code, phase };
}

/** The code of the table this page shows. */
export const shownTable = () => table?.code;

/** Another page opened: its reports name no table. */
export function forgetTable() {
  table = undefined;
}

/** Sends one report of `thrown`, once however often it is noticed. */
export function reportCrash(thrown: unknown, source: CrashReport['source']) {
  if (typeof thrown === 'object' && thrown) {
    if (reported.has(thrown)) return;
    reported.add(thrown);
  }
  const { pathname } = window.location;
  send(crashError(thrown), source, pathname, {
    ...(table && pathname === '/table' && { table }),
  });
}

/** The path of `address` on this site, without its query string. */
const pathOf = (address: unknown) => {
  try {
    return new URL(String(address), window.location.origin).pathname;
  } catch {
    return '/';
  }
};

function send(
  error: CrashError,
  source: CrashReport['source'],
  path: string,
  at: Pick<CrashReport, 'table'> = {},
) {
  if (!config || reports >= REPORTS_PER_PAGE_LOAD) return;
  reports++;
  const report: CrashReport = {
    error,
    source,
    origin: window.location.origin,
    path,
    app: isNativeShell() ? 'ios' : 'browser',
    ...deviceOf(navigator.userAgent, navigator.maxTouchPoints),
    ...at,
  };
  // A failure here must not become a rejection that is reported in turn.
  import('./sentry.ts').then(
    ({ sendCrash }) => sendCrash(config, report),
    () => {},
  );
}

/** Reports what reaches the window. Call once per page load. */
export function watchForCrashes() {
  window.addEventListener('error', ({ error }: ErrorEvent) => {
    // Without a thrown value it is a browser notice (a resize loop) or a
    // script of another site, which the browser tells nothing about.
    if (error !== null && error !== undefined) reportCrash(error, 'error');
  });
  window.addEventListener('unhandledrejection', ({ reason }) =>
    reportCrash(reason, 'unhandledrejection'),
  );
  // iOS ended the page for its memory or its work, and the app shell loaded it
  // again (mobile/native/ios). There is no error to tell of, only the path.
  window.addEventListener(NATIVE_EVENT, (event) => {
    const { type, path } = (event as CustomEvent<Record<string, unknown>>)
      .detail;
    if (type === 'stopped')
      send(
        { name: 'WebPageStopped', message: 'iOS stopped the page', stack: '' },
        'app-shell',
        pathOf(path),
      );
  });
}
