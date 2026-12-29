# Crash reports

A crash in a player's browser or in the iOS app sends one report to the Sentry
project `fearville-web`. Server errors are not sent there: they stay in Workers
Logs ([server-foundations.md](server-foundations.md#http-helpers)).

## What sends one

| Crash                                                     | Noticed by                                                              |
| --------------------------------------------------------- | ----------------------------------------------------------------------- |
| An error nothing caught                                   | `error` on the window (`watchForCrashes`)                               |
| A promise rejection nothing handled                       | `unhandledrejection` on the window                                      |
| A render error that puts the error page up                | `useCrashReport` in `app/error.tsx` and `app/global-error.tsx`          |
| iOS ended the app's web page (too much memory or graphics work), and Capacitor loaded it again | `FearvilleStoppedPages` in `mobile/native/ios/FearvilleBridgeViewController.swift`, then the `stopped` event in `lib/native/capacitor.ts`, sent by the page that loads next |
| The test control on the staging tools page (`/staging`)   | the first row; the page does not exist in production                    |

A stopped page leaves no error: its report is named `WebPageStopped` and holds
the path the page was on, never the table or its phase.

One error is one report however often it is noticed, and a page load sends at
most ten. Nothing is sent where `SENTRY_BROWSER_DSN` is unset: local
development, CI and tests.

## What a report holds

The error's name and stack, its message when that is safe (below), the release
(the deployed commit), the environment, `app` (`browser` or `ios`), the browser
and the operating system, the page's path, and on `/table` the table code and
the phase. Nothing else: no account or seat id, IP address, cookie, query
string, request, console text, page text, clicks, typed input or anything of
the game. There is no tracing and no session replay.

- **Messages.** The app builds errors from the server's answers, and a browser
  quotes the data it failed on, so a message can hold game data. `safeMessage`
  in [error.ts](../lib/crash-reports/error.ts) lists the messages known to come
  from the browser or from React and drops the parts that vary with data. Any
  other error is sent as its name and stack. To see the message of a new kind
  of error, add its fixed text there; never let a message through unmatched.
- **The SDK's own collection.** [sentry.ts](../lib/crash-reports/sentry.ts)
  uses Sentry's client without integrations, asks Sentry not to store the
  sender's IP address, and `onlyReportFields` copies the allowed fields into
  what leaves the page, whatever the SDK added. A new field goes there and in
  [privacy-data-inventory.md](privacy-data-inventory.md) and the privacy page.

## How it reaches Sentry

The Worker writes the DSN, environment and release into each document as
`<meta name="fearville-crash-reports">` (`pageCrashConfig()`, `app/layout.tsx`)
from the `SENTRY_*` values of `wrangler.jsonc` and the deploy
([deploy-pipeline.md](deploy-pipeline.md)). The DSN can only send reports, so it
is not a secret. The browser downloads the SDK at the first crash, so a page
that works never loads it. A page left open across a deploy may no longer find
that file; its crash is then not reported.

Tests: `tests/crash-reports.test.ts` (what a report holds) and
`tests/browser/crash-reports.spec.ts` (when one is sent, against a stand-in for
Sentry).
