'use client';
/* Overflow regions need keyboard focus so their contents can be scrolled. */
/* eslint-disable jsx-a11y/no-noninteractive-tabindex */
import type { ReactNode } from 'react';
import { useScrollEdges } from '@/hooks/use-scroll-edges';

/**
 * The Sphinx street's sideways scroll region. Shows a fade and arrow at each
 * edge that hides part of the street, so phone players can tell it continues
 * (FEAR-22). Shared by the Night Rite and the Puzzle Room.
 */
export function StreetViewport({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [ref, edges] = useScrollEdges<HTMLElement>();
  return (
    <div
      className="street-scroll"
      data-more-west={edges.start || undefined}
      data-more-east={edges.end || undefined}
    >
      <section
        ref={ref}
        className="sphinx-viewport"
        aria-label={label}
        tabIndex={0}
      >
        {children}
      </section>
      <span className="street-cue street-cue-west" aria-hidden="true">
        <span>‹</span>
      </span>
      <span className="street-cue street-cue-east" aria-hidden="true">
        <span>›</span>
      </span>
    </div>
  );
}
