'use client';
import { useEffect, useRef } from 'react';
import { showNotice } from '@/components/short-notice';
import type { GameView } from '@/lib/game/view';

/**
 * Tells everyone at the table, on whatever tab they are, that it went online
 * or in person while they were here. It sits at the root of the table, keyed
 * by the seat, so a table somebody comes to says nothing.
 */
export function WhereNotice({ game }: { game: Pick<GameView, 'online'> }) {
  const online = !!game.online;
  const last = useRef(online);
  useEffect(() => {
    if (last.current === online) return;
    last.current = online;
    showNotice(
      online
        ? 'This table is online. Talk in Messages.'
        : 'This table is in person. Talk face to face.',
    );
  }, [online]);
  return null;
}
