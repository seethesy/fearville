'use client';
/* oxlint-disable next/no-img-element -- Local drawn art at a fixed size. */
import { useState } from 'react';
import { rankOf } from '@/lib/social/ranks';

/** Whether an Elo has a badge to show: private Elo and new ranks have none. */
export const hasBadge = (elo: number | undefined): elo is number =>
  elo !== undefined && !!rankOf(elo).picture;

/** The badge of a player's rank. A tap shows the rank's name on it. */
export function RankBadge({ elo }: { elo: number }) {
  const [named, setNamed] = useState(false);
  const { name, picture } = rankOf(elo);
  return (
    <button
      type="button"
      className="rank-badge"
      aria-label={`Rank: ${name}`}
      aria-pressed={named}
      onClick={() => setNamed(!named)}
      onBlur={() => setNamed(false)}
    >
      <img src={picture} alt="" width="76" height="76" draggable={false} />
      {named && <span aria-hidden="true">{name}</span>}
    </button>
  );
}
