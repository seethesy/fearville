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

/**
 * Loads the home page and the first scripts and stylesheets it links. For a
 * few seconds after a deploy the edge can still answer with the page of the
 * version before, whose files are gone, so a failure starts again from the
 * page. The last failure is thrown.
 */
export async function checkHomePage(get, wait, attempts = 6) {
  for (let attempt = 1; ; attempt++) {
    try {
      const assets = assetPaths(await (await get('/')).text());
      if (!assets.length)
        throw Error('The home page links no scripts or styles.');
      for (const path of assets.slice(0, 3)) await get(path);
      return;
    } catch (error) {
      if (attempt >= attempts) throw error;
      await wait();
    }
  }
}
