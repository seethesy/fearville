import type { Friend } from '@/lib/social/view';
import { lastSeen } from '@/lib/social/last-seen';

/** What there is to say of when a friend was here; nothing when they hide it. */
export const presenceText = (
  { online, lastSeen: at }: Pick<Friend, 'online' | 'lastSeen'>,
  now: number,
) => (online ? 'Online' : at ? lastSeen(at, now) : '');

export function Presence({ friend, now }: { friend: Friend; now: number }) {
  const text = presenceText(friend, now);
  return (
    text && (
      <span className={friend.online ? 'presence online' : 'presence'}>
        {text}
      </span>
    )
  );
}
