// Waiting for a table's server-side timers in integration suites, without
// sleeping for a timer's full length.
import { d1 } from './local-d1.ts';
import type { GameView } from './api.ts';

type Waiting = { timeout?: number; interval?: number; message?: string };

/**
 * Poll until a server-side change is visible. `check` returns a truthy value
 * once it is; that value is returned. Fails after `timeout` ms.
 */
export async function waitFor<T>(
  check: () => T | Promise<T>,
  { timeout = 20_000, interval = 250, message = 'Condition' }: Waiting = {},
): Promise<Exclude<T, false | null | undefined>> {
  const deadline = Date.now() + timeout;
  for (;;) {
    const value = await check();
    if (value) return value as Exclude<T, false | null | undefined>;
    if (Date.now() > deadline)
      throw Error(`${message} not met within ${timeout / 1000} s.`);
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
}

/**
 * The table's view once the players' night-choice window has closed. The
 * table commits when that timer fires, so the view must also be newer than
 * `version`, the version from before the timer fired; an action sent with the
 * returned view's version is then not refused as out of date.
 */
export function nightChoiceWindowClosed(
  read: () => Promise<GameView>,
  version: number,
  options: Waiting = {},
) {
  return waitFor(
    async () => {
      const view = await read();
      return (
        view.serverNow >= (view.nightChoiceDeadline ?? 0) &&
        view.version > version &&
        view
      );
    },
    { message: 'Night-choice window closed', ...options },
  );
}

/**
 * Close the players' night-choice window now and resolve with the table's
 * view once it has closed. `read` gets the table's view over HTTP; `sql` runs
 * statements on the table's database.
 *
 * This edits the table in the local D1 database: a table loads a row whose
 * version it did not write on the next HTTP read (`currentMethod` in
 * lib/game/table-object/storage.ts), then handles the lapsed deadline as if
 * its timer had fired. The Worker itself has no way to shorten a timer.
 */
export async function closeNightChoices(
  read: () => Promise<GameView>,
  sql: (
    statement: string,
  ) => ReturnType<typeof d1> | Promise<ReturnType<typeof d1>> = d1,
) {
  // Reading over HTTP first writes what the table still holds back to D1, so
  // the edit below discards no choice.
  const { code, serverNow } = await read();
  const [{ results }] = await sql(
    `UPDATE sessions SET version=version+1,state=json_set(state,'$.nightChoiceDeadline',${serverNow},'$.nightChoiceDeadlines',json('{}')) WHERE code='${code}' AND json_extract(state,'$.phase')='night' RETURNING version`,
  );
  if (!results.length) throw Error(`Table ${code} is not in its night.`);
  return nightChoiceWindowClosed(read, results[0].version, { interval: 25 });
}
