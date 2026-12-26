const MINUTE = 60_000;
const plural = (n: number, unit: string) =>
  `${n} ${unit}${n === 1 ? '' : 's'} ago`;

/** "Last seen 2 hours ago": when a friend was last in the app, in words. */
export function lastSeen(at: number, now: number) {
  const minutes = Math.floor((now - at) / MINUTE);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const ago =
    minutes < 3
      ? 'just now'
      : hours < 1
        ? plural(minutes, 'minute')
        : days < 1
          ? plural(hours, 'hour')
          : days < 30
            ? plural(days, 'day')
            : days < 365
              ? plural(Math.floor(days / 30), 'month')
              : plural(Math.floor(days / 365), 'year');
  return `Last seen ${ago}`;
}
