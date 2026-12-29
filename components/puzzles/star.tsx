/* oxlint-disable jsx-a11y/prefer-tag-over-role -- Several drawings that say one thing. */
import { useId, type CSSProperties } from 'react';

// The beveled gold star of a campaign (app/styles/puzzle-stars.css). A star
// not won yet is the same shape, dark, with an outline.
const SHAPE =
  'M32 4l8.6 18.2 19.9 2.6-14.6 13.8 3.7 19.8L32 48.8 14.4 58.4l3.7-19.8L3.5 24.8l19.9-2.6z';
const SHADED =
  'M32 4v30l-8.6-11.8zM32 34l28.5-9.2L46 38.6zM32 34l17.6 24.4L32 48.8zM32 34L14.4 58.4l3.7-19.8zM32 34L3.5 24.8l19.9-2.6z';
const LIT = 'M32 4v30l8.6-11.8z';
const GLOW = 'M32 34L3.5 24.8l14.6 13.8z';
const RIM = 'M32 12l6.3 13.5 14.7 2-10.8 10 2.8 14.5L32 45';

export function Star({ won = true }: { won?: boolean }) {
  const fill = useId();
  return (
    <svg
      className="star"
      viewBox="0 0 64 64"
      aria-hidden="true"
      data-won={won || undefined}
    >
      <linearGradient id={fill} x2={won ? 0.3 : 0} y2="1">
        <stop />
        {won && <stop offset=".45" />}
        <stop offset="1" />
      </linearGradient>
      <path className="star-shape" d={SHAPE} fill={`url(#${fill})`} />
      {won ? (
        <>
          <path className="star-shaded" d={SHADED} />
          <path className="star-lit" d={LIT} />
          <path className="star-lit star-glow" d={GLOW} />
        </>
      ) : (
        <path className="star-rim" d={RIM} />
      )}
    </svg>
  );
}

/** A level's three places in a gentle arc, the stars it has earned first. */
export function StarArc({
  won,
  id,
  className = '',
}: {
  won: number;
  id?: string;
  className?: string;
}) {
  return (
    <span
      id={id}
      className={`star-arc ${className}`}
      role="img"
      aria-label={`${won} of 3 stars`}
    >
      {[1, 2, 3].map((place) => (
        <i key={place} style={{ '--place': place - 2 } as CSSProperties}>
          <Star won={place <= won} />
        </i>
      ))}
    </span>
  );
}

/** The stars won on a map, out of all there are. */
export function StarTotal({ won, of }: { won: number; of: number }) {
  return (
    <span
      className="campaign-total"
      role="img"
      aria-label={`${won} of ${of} stars`}
    >
      <Star />
      {won} / {of}
    </span>
  );
}
