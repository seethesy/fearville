'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  TableConnection,
  unansweredVoice,
  type ConnectionPhase,
} from '@/lib/game/socket-client';
import type { VoiceTransport } from '@/lib/voice/frames';
import { markCatchUp } from '@/lib/motion';
import { playSound } from '@/components/hub/sound';
import type { ViewEnvelope } from '@/lib/game/socket-protocol';
import type { GameView } from '@/lib/game/view';
import { sendTableAction, wakeOnReturn } from '@/lib/game/table-transport';
import {
  unsentText,
  type TextDelivery,
  type TextRequest,
  type TextTransport,
} from '@/lib/game/online/text';
/** A drop shorter than this (a flapping network) makes no sound. */
const LOST_AFTER = 2000;

export function useTableSocket({
  code,
  me,
  pov,
  version,
  onView,
  poll,
}: {
  code?: string;
  me?: string;
  pov?: string;
  version?: number;
  onView: (view: GameView) => void;
  poll: () => Promise<void>;
}) {
  const [connected, setConnected] = useState(false);
  const [phase, setPhase] = useState<ConnectionPhase>('connecting');
  // The open connection's id. An Online Play house visit belongs to one.
  const [session, setSession] = useState<string>();
  const lastVersion = useRef(version ?? 0);
  useEffect(() => {
    lastVersion.current = version ?? 0;
  }, [version]);
  const active = useRef<TableConnection | null>(null);
  // Online Play text: said over the open connection, heard by whoever
  // listens. Neither changes when the connection is replaced.
  const hearers = useRef(new Set<(frame: TextDelivery) => void>());
  const text = useMemo<TextTransport>(
    () => ({
      say: (request: TextRequest) =>
        active.current?.say(request) ?? Promise.resolve(unsentText(request.id)),
      listen: (listener) => {
        hearers.current.add(listener);
        return () => void hearers.current.delete(listener);
      },
    }),
    [],
  );
  // Asks for a place in voice, over the open connection.
  const voice = useMemo<VoiceTransport>(
    () => ({
      ask: (request) =>
        active.current?.voice(request) ??
        Promise.resolve(unansweredVoice(request.id)),
    }),
    [],
  );
  const actionFetch = useCallback(
    (input: string, init: RequestInit) =>
      sendTableAction(active.current, input, init),
    [],
  );
  const apply = useCallback(
    (frame: ViewEnvelope) => onView(frame.data),
    [onView],
  );
  useEffect(() => {
    let wasLive = false;
    // The connection's sounds: lost once a drop has lasted LOST_AFTER, and
    // restored when that lost connection is live again. The first
    // connection makes none.
    let lost = false;
    let losing = 0;
    const connection = new TableConnection({
      code: code ?? '',
      me: me ?? '',
      poll,
      view: apply,
      status: setConnected,
      phase: (next) => {
        // Live again: the catch-up view has arrived; what follows is live.
        if (next === 'live') {
          if (wasLive) markCatchUp(300);
          wasLive = true;
          window.clearTimeout(losing);
          losing = 0;
          if (lost) playSound('connection.restored');
          lost = false;
        } else if (wasLive && next !== 'connecting' && !lost && !losing)
          losing = window.setTimeout(() => {
            losing = 0;
            lost = true;
            playSound('connection.lost');
          }, LOST_AFTER);
        setPhase(next);
      },
      session: setSession,
      text: (frame) => {
        for (const hear of hearers.current) hear(frame);
      },
      version: () => lastVersion.current,
      connect: () => {
        // After a drop, the first view on the new connection catches up on
        // what happened while away: its events show their end state
        // (lib/motion.ts).
        if (wasLive) markCatchUp(10_000);
        const url = new URL('/api/table/socket', location.href);
        url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
        url.searchParams.set('code', code!);
        if (pov && pov !== 'host') url.searchParams.set('pov', pov);
        // Receive pushes as changes to the last view.
        url.searchParams.set('deltas', '1');
        return new WebSocket(url);
      },
    });
    active.current = connection;
    connection.start();
    const stopWaking = wakeOnReturn(connection);
    return () => {
      window.clearTimeout(losing);
      connection.stop();
      if (active.current === connection) active.current = null;
      setConnected(false);
      stopWaking();
    };
  }, [code, me, pov, poll, apply]);
  return {
    connected,
    phase,
    session,
    text,
    voice,
    retry: () => active.current?.resume(),
    fetch: actionFetch,
  };
}
