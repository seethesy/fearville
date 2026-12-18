'use client';
import { useEffect, useRef, useState } from 'react';
import { returnStep, type HouseTab } from '@/lib/game/house-return';
import type { GameView } from '@/lib/game/view';
import { useHouseAction } from './house-actions.ts';

// The tab that was inside a house asks for its place back as soon as it has
// a new connection; the seat's other tabs only offer it (**Continue here**).

const key = (code: string) => 'fearville-house-connection:' + code;

/** The connection this tab was inside on, kept through a refresh. */
function remembered(code: string): string {
  try {
    return sessionStorage.getItem(key(code)) ?? '';
  } catch {
    return '';
  }
}
function remember(code: string, session: string) {
  try {
    if (session) sessionStorage.setItem(key(code), session);
    else sessionStorage.removeItem(key(code));
  } catch {
    /* Without storage only a refresh forgets the connection. */
  }
}

/**
 * Returns this tab to the house it was in after its connection was lost,
 * once per new connection, and reports when the place was not kept.
 * `session` is the open connection's id. Mount it once per table screen.
 */
export function useHouseReturn(game: GameView, session: string | undefined) {
  const { run } = useHouseAction();
  const online = game.online;
  const code = game.code;
  const visit = online?.visit?.session;
  const hold = online?.reservation?.session;
  const discovery = !!online?.directory;
  const tab = useRef<HouseTab>(null);
  const loaded = useRef(false);
  const [lost, setLost] = useState(false);
  useEffect(() => {
    if (!session) return;
    if (!loaded.current) {
      loaded.current = true;
      const before = remembered(code);
      if (before) tab.current = { session: before, seen: false };
    }
    const step = returnStep(tab.current, session, { visit, hold, discovery });
    if (step.tab?.session !== tab.current?.session)
      remember(code, step.tab?.session ?? '');
    tab.current = step.tab;
    if (step.ask) void run({ action: 'returnToHouse', was: step.ask });
    // What the table answered is news from outside: it reaches the
    // notice after the effect, and being inside again takes it away.
    const report = step.lost ? true : visit === session ? false : null;
    if (report !== null) queueMicrotask(() => setLost(report));
  }, [session, visit, hold, discovery, code, run]);
  return {
    /** This tab came back to find its place gone, and is in the Square. */
    lost: lost && discovery && !visit && !hold,
    dismiss: () => setLost(false),
  };
}
