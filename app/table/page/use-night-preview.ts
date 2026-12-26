'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CommandPreview } from '@/lib/game/view/command-preview';
import type { TableContext } from './display.tsx';

/** How long the fields rest before the server is asked. */
const REST = 250;

export type NightPreview = Pick<CommandPreview, 'messages' | 'untrue'> & {
  /** Why the server would refuse the task as it stands. */
  refused?: string;
};

/**
 * What resolving the open task would send, word for word, or why the server
 * would refuse it. It is asked whenever the command changes, and changes
 * nothing. `check` asks at once, for a press that comes before the answer.
 */
export function useNightPreview(
  socket: Pick<TableContext['socket'], 'connected' | 'fetch'>,
  version: number,
  payload: Record<string, unknown> | null,
  /** What else the answer depends on, such as the player's statuses. */
  state: string,
) {
  const command = payload && JSON.stringify(payload);
  const key = command && `${state}|${command}`;
  const [reply, setReply] = useState<{ key: string; preview: NightPreview }>();
  const latest = useRef({ key, version });
  useEffect(() => {
    latest.current = { key, version };
  });
  const { connected, fetch } = socket;
  const check = useCallback(async (): Promise<NightPreview | null> => {
    if (!command || !key) return null;
    try {
      const response = await fetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(JSON.parse(command) as object),
          action: 'night',
          preview: true,
          version: latest.current.version,
        }),
      });
      const data = (await response.json()) as CommandPreview & {
        error?: string;
      };
      const preview = response.ok
        ? { messages: data.messages, untrue: data.untrue }
        : { refused: data.error ?? 'This task cannot be resolved yet.' };
      if (latest.current.key === key) setReply({ key, preview });
      return preview;
    } catch {
      // Offline: the press itself says so.
      return null;
    }
  }, [command, key, fetch]);
  useEffect(() => {
    if (!key || !connected) return;
    const timer = setTimeout(() => void check(), REST);
    return () => clearTimeout(timer);
  }, [key, connected, check]);
  return {
    /** For the command as it stands; null until the server has answered. */
    preview: reply && reply.key === key ? reply.preview : null,
    /** The last answer, to keep on screen while the next one comes. */
    last: key ? (reply?.preview ?? null) : null,
    check,
  };
}
