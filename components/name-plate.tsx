'use client';
// The framed plate under a player's picture: display name, username, Elo and
// rank badge. The same on the profile and the friend card, with the three
// figures under it.
import type { CSSProperties, ReactNode } from 'react';
import { hasBadge, RankBadge } from './rank-badge';

export const figure = (n: number) => n.toLocaleString();
export const percent = (n: number | null) =>
  n === null ? '–' : `${Math.round(n)}%`;

export function NamePlate({
  name,
  handle,
  elo,
  peakElo,
  heading: Heading = 'h2',
  action,
}: {
  name: string;
  handle: string | null;
  /** Left out when the player keeps it private: no Elo and no badge show. */
  elo?: number;
  peakElo?: number;
  /** `p` in a popup, whose own title says the name. */
  heading?: 'h1' | 'h2' | 'p';
  /** An icon button at the plate's end. */
  action?: ReactNode;
}) {
  return (
    <div className="name-plate" data-badge={hasBadge(elo) || undefined}>
      {hasBadge(elo) && <RankBadge elo={elo} />}
      <div className="name-plate-frame">
        <Heading
          className="name-plate-name"
          style={{ '--letters': Math.max(name.length, 6) } as CSSProperties}
        >
          {name}
        </Heading>
        <span className="name-plate-handle">
          {handle ? '@' + handle : 'No username yet'}
        </span>
        {elo !== undefined && (
          <span className="name-plate-elo">
            <b>{figure(elo)} Elo</b>
            {peakElo !== undefined && <> · Peak {figure(peakElo)}</>}
          </span>
        )}
      </div>
      {action}
    </div>
  );
}

export type Figure = {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone?: 'good' | 'evil' | 'gold';
  /** A small tilted crown on the label. */
  crown?: boolean;
};

/** Up to three large figures in a row, a thin rule between them. */
export function Figures({ figures }: { figures: Figure[] }) {
  return (
    <dl className="figure-row">
      {figures.map(({ label, value, note, tone, crown }) => (
        <div key={label} data-tone={tone}>
          <dt>
            {crown && (
              <svg viewBox="0 0 19 16" aria-hidden="true">
                <path d="M2.3 13.8 1 4.3 5.6 7.4 9.5 1.4 13.4 7.4 18 4.3 16.7 13.8Z" />
                <circle cx="9.5" cy="9" r="1.5" />
              </svg>
            )}
            {label}
          </dt>
          <dd className="figure">{value}</dd>
          {note && <dd className="figure-note">{note}</dd>}
        </div>
      ))}
    </dl>
  );
}
