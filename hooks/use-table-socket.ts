'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  TableConnection,
  type ConnectionPhase,
} from '@/lib/game/socket-client';
import { onLifecycle } from '@/lib/native/bridge';
import { markCatchUp } from '@/lib/motion';
import type { ViewEnvelope } from '@/lib/game/socket-protocol';
import type { GameView } from '@/lib/game/view';
import { tableActionFetch } from '@/lib/game/action-fetch';
import type { Command } from '@/lib/game/types';
import {
  unsentText,
  type TextDelivery,
  type TextRequest,
  type TextTransport,
} from '@/lib/game/online/text';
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
  const actionFetch = useCallback(async (input: string, init: RequestInit) => {
    if (
      typeof init.body !== 'string' ||
      !['/api/game', '/api/rite'].includes(input)
    )
      return tableActionFetch(input, init);
    const id = crypto.randomUUID();
    const command = {
      ...JSON.parse(init.body),
      requestId: id,
      compactRecaps: true,
      // Over the socket the view arrives once, by push; the ack
      // carries only the result. HTTP fallback replies still include it.
      viewByPush: true,
    } as Command;
    const sent = active.current?.send(command, id);
    if (!sent)
      return tableActionFetch(input, {
        ...init,
        body: JSON.stringify(command),
      });
    const ack = await sent;
    const result = ack.data ?? {
      error: ack.error,
      summary: ack.summary,
      version: ack.version,
    };
    return new Response(JSON.stringify(result), {
      status: ack.ok ? 200 : (ack.status ?? 400),
      headers: { 'Content-Type': 'application/json' },
    });
  }, []);
  const apply = useCallback(
    (frame: ViewEnvelope) => onView(frame.data),
    [onView],
  );
  useEffect(() => {
    let wasLive = false;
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
        }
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
    let resumeTimer: ReturnType<typeof setTimeout> | undefined;
    const reconnect = () => {
      clearTimeout(resumeTimer);
      resumeTimer = setTimeout(() => connection.resume(), 0);
    };
    const resume = () => {
      if (!document.hidden) reconnect();
    };
    const unsubscribe = onLifecycle((event) => {
      if (event === 'resume' || event === 'online') reconnect();
    });
    window.addEventListener('focus', resume);
    window.addEventListener('pageshow', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      connection.stop();
      clearTimeout(resumeTimer);
      if (active.current === connection) active.current = null;
      setConnected(false);
      unsubscribe();
      window.removeEventListener('focus', resume);
      window.removeEventListener('pageshow', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [code, me, pov, poll, apply]);
  return {
    connected,
    phase,
    session,
    text,
    retry: () => active.current?.resume(),
    fetch: actionFetch,
  };
}
