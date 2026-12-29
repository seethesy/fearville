// The part of crash reporting that uses Sentry's SDK. The browser downloads it
// at the first crash (./client.ts), so a page that never crashes never pays
// for it. The SDK collects nothing by itself here: no integrations (they
// record clicks, console text, requests and the page address), no tracing, no
// replay. It reads the stack, adds the source-map IDs and sends.
import {
  BrowserClient,
  Scope,
  defaultStackParser,
  makeFetchTransport,
  type ErrorEvent,
  type StackFrame,
} from '@sentry/browser';
import type { CrashConfig } from './config.ts';
import type { Named } from './device.ts';
import type { CrashError } from './error.ts';

export type CrashReport = {
  error: CrashError;
  /** What noticed the crash. */
  source: 'error' | 'unhandledrejection' | 'error-page' | 'app-shell';
  /** The page's origin, and its path without the query string. */
  origin: string;
  path: string;
  app: 'browser' | 'ios';
  browser: Named;
  os: Named;
  /** At a table only. */
  table?: { code: string; phase: string };
};

const FUNCTION_NAME =
  /^(?:(?:new|async|get|set|static|bound) )?[\w$.<>#/*]{1,100}$/;

/**
 * A frame with only names from the code in it: the file's address loses its
 * query string, and a file that is not the app's, such as a browser
 * extension's, is not named.
 */
function plainFrame(frame: StackFrame, origin: string): StackFrame {
  const { filename = '', lineno, colno } = frame;
  const own = filename.startsWith(`${origin}/`);
  // Chrome adds the key a function was called by: "Object.a [as b]".
  const name = frame.function?.replace(/ \[as .*\]$/, '') ?? '';
  return {
    filename: own ? origin + new URL(filename).pathname : '<elsewhere>',
    function: FUNCTION_NAME.test(name) ? name : '?',
    in_app: own,
    ...(lineno !== undefined && { lineno }),
    ...(colno !== undefined && { colno }),
  };
}

/** The whole report, before the SDK adds its release, time and IDs. */
export function crashEvent(report: CrashReport): ErrorEvent {
  const { error, table } = report;
  const frames = defaultStackParser(error.stack).map((frame) =>
    plainFrame(frame, report.origin),
  );
  return {
    type: undefined,
    platform: 'javascript',
    level: 'error',
    exception: {
      values: [
        {
          type: error.name,
          value: error.message,
          ...(frames.length && { stacktrace: { frames } }),
          mechanism: { type: report.source, handled: false },
        },
      ],
    },
    contexts: { browser: report.browser, os: report.os },
    tags: {
      path: report.path,
      app: report.app,
      ...(table && { table: table.code, phase: table.phase }),
    },
  };
}

/**
 * The last step before a report leaves: only these fields go, whatever the SDK
 * or a later version of it added. Exported for the tests.
 */
export function onlyReportFields(event: ErrorEvent): ErrorEvent {
  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level,
    release: event.release,
    environment: event.environment,
    exception: event.exception,
    contexts: { browser: event.contexts?.browser, os: event.contexts?.os },
    tags: event.tags,
    // Which source map belongs to which file of the stack.
    debug_meta: event.debug_meta,
  };
}

let client: BrowserClient | undefined;

export function sendCrash(config: CrashConfig, report: CrashReport) {
  client ??= new BrowserClient({
    ...config,
    integrations: [],
    stackParser: defaultStackParser,
    transport: makeFetchTransport,
    transportOptions: { fetchOptions: { credentials: 'omit' } },
    // Off, or the report asks Sentry to store the sender's IP address.
    dataCollection: { userInfo: false },
    sendClientReports: false,
    beforeSend: onlyReportFields,
  });
  // A scope of its own: nothing set on the SDK's shared ones reaches it.
  client.captureEvent(crashEvent(report), undefined, new Scope());
}
