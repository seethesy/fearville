// The page's audio session on iOS (Safari and the app shell). A playing media
// element moves it to playback, which the silent switch does not silence. The
// soundtrack asks for ambient, so the switch silences it as it does event
// sounds; the alarm asks for playback, so the switch does not. The alarm wins
// while both ask, and with neither the session is what it was. Browsers
// without the Audio Session API skip this.

const TYPES = { alarm: 'playback', music: 'ambient' } as const;
type User = keyof typeof TYPES;

const users = new Set<User>();
let before: string | undefined;

/** Ask for the session a sound needs, or let it go. */
export function audioSession(user: User, on: boolean) {
  const session = (
    globalThis.navigator as
      | (Navigator & { audioSession?: { type: string } })
      | undefined
  )?.audioSession;
  if (!session) return;
  if (on) users.add(user);
  else users.delete(user);
  const first = (['alarm', 'music'] as const).find((each) => users.has(each));
  try {
    if (first) {
      before ??= session.type;
      if (session.type !== TYPES[first]) session.type = TYPES[first];
    } else if (before !== undefined) {
      session.type = before;
      before = undefined;
    }
  } catch {
    /* The default session. */
  }
}
