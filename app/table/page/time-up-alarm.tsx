'use client';
import { useEffect, useState } from 'react';
import type { GameView } from '@/lib/game/view';
import { prepareAlarm, ringAlarm } from '@/components/hub/alarm';
import { alarmDeadline } from '@/lib/sound/alarm';

/**
 * Rings a player's phone while the table's phase waits at 0:00. It sits at the
 * root of the table, so no tab, dialog or puzzle over the page stops it: only
 * a view whose timer is no longer at 0:00 does (the next phase, added time,
 * the game's end), or closing the table. `offset` is the server's clock less
 * this device's.
 */
export function TimeUpAlarm({
  game,
  offset,
}: {
  game: GameView;
  offset: number;
}) {
  const deadline = alarmDeadline(game);
  // The countdown that ran out on this device; another one has another end.
  const [reached, setReached] = useState<number | null>(null);
  const counts = deadline !== null;
  useEffect(() => {
    if (counts) prepareAlarm();
  }, [counts]);
  useEffect(() => {
    if (deadline === null) return;
    const left = deadline - (Date.now() + offset);
    const timer = setTimeout(() => setReached(deadline), Math.max(0, left));
    return () => clearTimeout(timer);
  }, [deadline, offset]);
  const up = counts && reached === deadline;
  useEffect(() => (up ? ringAlarm() : undefined), [up]);
  return null;
}
