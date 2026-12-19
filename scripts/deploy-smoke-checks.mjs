// Pure checks for scripts/deploy-smoke.mjs, kept apart so unit tests can
// load them without deployment credentials.

// The `/api/session` refusal while maintenance pauses new games. Must match
// NEW_GAMES_OFF in lib/flags/game.ts (a unit test keeps them equal).
export const NEW_GAMES_PAUSED =
  'New games are paused for maintenance. Try again soon.';

/** Whether `/api/flags` says maintenance has paused new games. */
export function newGamesPaused(flags) {
  return flags?.maintenance?.newGamesDisabled === true;
}

/**
 * Throws unless a table create was refused the way maintenance refuses it:
 * HTTP 400 with the paused-games message.
 */
export function assertPausedRefusal(status, body) {
  if (status !== 400 || body?.error !== NEW_GAMES_PAUSED)
    throw Error(
      `Maintenance smoke expected HTTP 400 "${NEW_GAMES_PAUSED}", got HTTP ${status}.`,
    );
}

/** Same-origin script and stylesheet paths a page links to. */
export function assetPaths(html) {
  return [
    ...new Set(
      [
        ...String(html).matchAll(
          /(?:src|href)="(\/[^"/][^"]*\.(?:js|css))(?:\?[^"]*)?"/g,
        ),
      ].map((m) => m[1]),
    ),
  ];
}
