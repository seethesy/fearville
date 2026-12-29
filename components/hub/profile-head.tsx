'use client';
// The top of every profile: the picture in the boat, the name plate and three
// figures. The picture itself is part of the scene behind the page.
import type { ReactNode } from 'react';
import type { Sailor } from '@/components/scene';
import { figure, Figures, NamePlate, percent } from '@/components/name-plate';
import { PlayerAvatar } from '@/components/player-avatar';
import type { Stats } from '@/lib/social/stats';
import { countOf } from '@/lib/utils';

/** The player for `HubShell`'s boat; `stats` only when the viewer sees them. */
export const sailorOf = (
  { avatar, backdrop }: { avatar?: string; backdrop?: string },
  id: string,
  stats?: Stats | null,
): Sailor => ({
  picture: <PlayerAvatar avatar={avatar} backdrop={backdrop} id={id} />,
  ...(stats && {
    progress: stats.progression.earned / stats.progression.required,
  }),
});

function side({ wins, losses }: { wins: number; losses: number }) {
  const played = wins + losses;
  return {
    value: percent(played ? (wins / played) * 100 : null),
    note: played ? `${wins}–${losses}` : 'No games',
  };
}

export function ProfileHead({
  name,
  handle,
  stats,
  heading,
  picture,
  action,
}: {
  name: string;
  handle: string | null;
  /** Null when the player keeps them private from this viewer. */
  stats: Stats | null | undefined;
  heading?: 'h1' | 'h2';
  /** Covers the picture in the boat, such as the button that edits it. */
  picture?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="profile-head">
      <div className="profile-boat">{picture}</div>
      <NamePlate
        name={name}
        handle={handle}
        elo={stats?.elo}
        peakElo={stats?.peakElo}
        heading={heading}
        action={action}
      />
      {stats && (
        <Figures
          figures={[
            { label: 'Good', tone: 'good', ...side(stats.town) },
            { label: 'Evil', tone: 'evil', ...side(stats.evil) },
            {
              label: 'MVPs',
              tone: 'gold',
              crown: true,
              value: figure(stats.mvpVotes),
              note: countOf(stats.games, 'game'),
            },
          ]}
        />
      )}
      {stats === null && (
        <p className="profile-private">Statistics are private.</p>
      )}
    </div>
  );
}

/** The level, spoken with the way to the next one. */
export function Level({ stats }: { stats: Stats }) {
  const { level, remaining } = stats.progression;
  return (
    <strong className="profile-level">
      Level <span className="figure">{level}</span>
      <span className="sr-only">
        , {figure(Math.ceil(remaining))} XP to level {level + 1}
      </span>
    </strong>
  );
}
