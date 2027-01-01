// What the table entry screen says when the table no longer accepts
// this device. Guests are never pointed at account features; signed-in
// players always keep a way to their saved lobbies. Nothing here depends on
// roles or other hidden information.
import type { Closure } from '@/lib/game/closures';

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
  closure,
  signedIn,
  code,
}: {
  /** Why the table is gone, when the server said that it was closed. */
  closure?: Closure['reason'];
  signedIn: boolean;
  code?: string;
}): EntryCopy {
  const saved = signedIn ? [SAVED_LOBBIES] : [];
  if (closure === 'everyoneLeft')
    return {
      heading: 'This table was closed',
      message:
        'Everyone had left it, so it was closed. Open another table or join one with its code.',
      links: [{ href: '/', label: 'Back to Play →' }, ...saved],
    };
  if (closure === 'lobbyClosed')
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
