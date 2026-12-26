'use client';
/* oxlint-disable next/no-img-element, jsx-a11y/prefer-tag-over-role -- Local drawn art, and several pictures that say one thing. */
import { useState } from 'react';

/**
 * The sign nailed across the picture of the player who would be executed.
 * Put it inside a positioned picture and change `up`: it slams on, and lifts
 * off, at once under Reduce motion. A sign that is up when the page opens
 * just hangs there.
 */
export function DoomedPlank({ up }: { up: boolean }) {
  const [seen, setSeen] = useState({ up, moved: false });
  if (seen.up !== up) setSeen({ up, moved: true });
  return (
    <span
      className="doomed-plank"
      data-up={up || undefined}
      data-moved={seen.moved || undefined}
    >
      <img src="/marks/plank.svg" alt="" draggable={false} />
      <b aria-hidden="true">Doomed</b>
      {up && <span className="sr-only">Doomed</span>}
    </span>
  );
}

/** A rating of 1 to 5 to look at; `StarRating` is the one to tap. */
export function Stars({ value }: { value: number }) {
  const full = Math.max(0, Math.min(5, Math.round(value)));
  return (
    <span className="stars" role="img" aria-label={`${value} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <img
          key={n}
          src={n <= full ? '/marks/star.svg' : '/marks/star-empty.svg'}
          alt=""
          draggable={false}
        />
      ))}
    </span>
  );
}

/** The Night Rite's sign: a moon in puzzle pieces. Its name stands beside it. */
export function NightRiteMark() {
  return (
    <img
      className="night-rite-mark"
      src="/marks/night-rite.svg"
      alt=""
      draggable={false}
    />
  );
}
