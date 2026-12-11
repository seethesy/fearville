import type { WhatsNewEntry } from './types.ts';

// FEAR-46: the What's new page in Help. Add an entry at the TOP of this list
// for every release with changes players will notice. A new entry shows an
// unread dot on Help until the viewer opens What's new; no other change is
// needed. Write for players: what they will see or can now do, not how it
// was built. See docs/features.md#whats-new.
export const WHATS_NEW: WhatsNewEntry[] = [
  {
    date: '2026-12-11',
    points: [
      'New: this What’s new page. Open it from Help to see what changed in each update. A dot on Help means there is something you haven’t read yet.',
      'New hand-drawn avatars, and you can choose a background color for yours.',
      'Deaths no longer play an animation.',
    ],
  },
];
