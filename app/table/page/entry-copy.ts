// FEAR-28: what the table entry screen says when the table no longer accepts
// this device. Guests are never pointed at account features; signed-in
// players always keep a way to their saved lobbies. Nothing here depends on
// roles or other hidden information.
export type EntryLink = { href: string; label: string };
export type EntryCopy = {
  heading: string;
  message: string;
  links: EntryLink[];
};

export const SAVED_LOBBIES: EntryLink = {
  href: '/account?tab=history',
  label: 'Open your saved lobbies →',
};

export function entryCopy({
  lobbyClosed,
  signedIn,
  code,
}: {
  lobbyClosed: boolean;
  signedIn: boolean;
  code?: string;
}): EntryCopy {
  const saved = signedIn ? [SAVED_LOBBIES] : [];
  if (lobbyClosed)
    return {
      heading: 'The Storyteller closed this lobby',
      message: 'This lobby is no longer open. Join another game with its code.',
      links: [{ href: '/', label: 'Join another game →' }, ...saved],
    };
  const join = /^(?:[0-9]{6}|[A-Z]{6})$/.test(code ?? '')
    ? '/?join=' + code
    : '/';
  return {
    heading: 'Return to your seat',
    message: signedIn
      ? 'This device is no longer seated at the table. Join again with the table code, or open your saved lobbies.'
      : 'This device is no longer seated at the table. Join again with the table code.',
    links: [{ href: join, label: 'Join again →' }, ...saved],
  };
}
