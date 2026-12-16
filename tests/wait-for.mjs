// Poll until a server-side timer has visibly fired, instead of sleeping for
// its full length. `check` returns a truthy value once the change is
// observable; that value is returned. Fails after `timeout` ms.
export async function waitFor(
  check,
  { timeout = 20_000, interval = 250, message = 'Condition' } = {},
) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const value = await check();
    if (value) return value;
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
export function nightChoiceWindowClosed(read, version) {
  return waitFor(
    async () => {
      const view = await read();
      return (
        view.serverNow >= (view.nightChoiceDeadline ?? 0) &&
        view.version > version &&
        view
      );
    },
    { message: 'Night-choice window closed' },
  );
}
