'use client';
import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

/**
 * A new phase's name on a wooden sign, dropping in on two chains over the
 * page's title and lifting away again (app/styles/motion.css). Taps go
 * through it. The title says the same to assistive technology.
 */
export function PhaseSign({ name }: { name: string }) {
  const sign = useRef<HTMLDivElement>(null);
  // Over the middle of the page, which a sidebar may push aside.
  useLayoutEffect(() => {
    const page = document.querySelector('.phase-band')?.getBoundingClientRect();
    if (page) sign.current!.style.left = `${page.left + page.width / 2}px`;
  }, []);
  return createPortal(
    <div
      className="phase-sign"
      data-testid="phase-sign"
      aria-hidden="true"
      ref={sign}
      style={{ left: '50%' }}
    >
      <strong>{name}</strong>
    </div>,
    document.body,
  );
}
