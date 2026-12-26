'use client';
/* oxlint-disable next/no-img-element, jsx-a11y/prefer-tag-over-role -- Local drawn art, and several pictures that say one thing. */
import { useState, type CSSProperties, type ReactNode } from 'react';

/** The most vote lanterns in one row. */
const ROW = 10;

/** A lantern: lit over unlit, so a change is one opacity. */
export function Lantern({ lit, flare }: { lit: boolean; flare?: boolean }) {
  return (
    <span
      className="lantern"
      data-lit={lit || undefined}
      data-flare={flare || undefined}
    >
      <img src="/marks/lantern.svg" alt="" draggable={false} />
      <img
        className="lantern-light"
        src="/marks/lantern-lit.svg"
        alt=""
        draggable={false}
      />
    </span>
  );
}

/**
 * One lantern for each vote an execution needs, lit from the left as Yes
 * votes arrive. A lantern flares as it lights and goes out without one. More
 * than ten stand in even rows.
 */
export function VoteLanterns({ yes, needed }: { yes: number; needed: number }) {
  // Only a vote that arrives while the lanterns are on screen flares.
  const [seen, setSeen] = useState({ yes, before: yes });
  if (seen.yes !== yes) setSeen({ yes, before: seen.yes });
  const rows = Math.max(1, Math.ceil(needed / ROW));
  return (
    <span
      className="vote-lanterns"
      role="img"
      aria-label={`${yes} Yes of ${needed} needed`}
      style={{ '--across': Math.ceil(needed / rows) } as CSSProperties}
    >
      {Array.from({ length: needed }, (_, i) => (
        <Lantern key={i} lit={i < yes} flare={i < yes && i >= seen.before} />
      ))}
    </span>
  );
}

export type PathStep = {
  key: string;
  state: 'done' | 'current' | 'waiting' | 'later';
  content: ReactNode;
};
const SPOKEN = {
  done: 'Done',
  current: 'Now',
  waiting: 'Waiting',
  later: 'Put off',
} as const;

/**
 * Steps down a dotted path, a lantern at each: unlit and dim once done,
 * large and lit for the current one, unlit while it waits and hung lower,
 * with the words "Put off", when it was put off.
 */
export function PathLanterns({
  label,
  steps,
}: {
  label: string;
  steps: PathStep[];
}) {
  return (
    <ol className="path-lanterns" aria-label={label}>
      {steps.map(({ key, state, content }) => (
        <li
          key={key}
          data-state={state}
          aria-current={state === 'current' ? 'step' : undefined}
        >
          <Lantern lit={state === 'current'} />
          <div>
            <span className={state === 'later' ? 'path-later' : 'sr-only'}>
              {SPOKEN[state]}
            </span>
            {content}
          </div>
        </li>
      ))}
    </ol>
  );
}
