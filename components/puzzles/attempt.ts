'use client';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { AttemptLine, type Said, type Unheard } from '@/lib/puzzles/line';
import type { AttemptView, PuzzleSource } from '@/lib/puzzles/types';

const NO_ANSWER =
  'The puzzle could not be loaded. Check your connection and try again.';

type Answer = Said & { attempt?: AttemptView; error?: string };
async function ask(
  body: Record<string, unknown>,
  options: RequestInit = {},
): Promise<Answer> {
  try {
    const response = await fetch('/api/puzzles/attempts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      ...options,
    });
    const data = (await response.json()) as Omit<Answer, 'status'>;
    return { ...data, status: response.status };
  } catch {
    return { status: 0 };
  }
}
/**
 * Says the steps of an earlier page that the server may not have heard: the
 * page went before the answer to its solve came. Heard twice, they count once.
 */
const sayAgain = (id: string, { until, ...word }: Unheard) =>
  ask({
    action: 'play',
    id,
    ...word,
    run: true,
    idle: Math.max(0, Date.now() - until),
  });
/** Moves everything this browser played as a guest to the account. */
export const claimPuzzles = () => ask({ action: 'claim' });

/** One attempt on the screen. Opened again, it is a new one of these. */
export type OpenAttempt = {
  key: number;
  view: AttemptView;
  line: AttemptLine;
};
let opened = 0;

/**
 * The puzzle being played, and asking the server for one. A new one only
 * replaces it with `setAttempt`, so the caller picks the moment: `open` waits
 * for `ready` first, and has nothing if the player went elsewhere meanwhile.
 */
export function useAttempts() {
  const [attempt, setAttempt] = useState<OpenAttempt | null>(null);
  const [pending, setPending] = useState<'play' | 'next' | 'url' | null>(null);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  /** The last puzzle's line: the next is asked for once it has let go. */
  const leaving = useRef<AttemptLine>(undefined);
  const open = useCallback(
    async (
      asked: PuzzleSource | { id: string; unheard?: Unheard },
      kind: 'play' | 'next' | 'url',
      ready?: () => Promise<void>,
    ): Promise<OpenAttempt | null> => {
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      setPending(kind);
      setError('');
      await leaving.current?.leave();
      const { unheard, ...wanted } = { unheard: undefined, ...asked };
      if ('id' in wanted && unheard) await sayAgain(wanted.id, unheard);
      if (controller.signal.aborted) return null;
      // Names this opening to the server, which lets one at a time play on.
      const holder = crypto.randomUUID();
      const said = await ask(
        {
          action: 'id' in wanted ? 'open' : 'start',
          holder,
          ...wanted,
        },
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return null;
      setPending(null);
      if (!said.attempt) {
        setError(said.error || NO_ANSWER);
        return null;
      }
      await ready?.();
      if (controller.signal.aborted) return null;
      return {
        key: ++opened,
        view: said.attempt,
        line: new AttemptLine(said.attempt, holder, (body, last) =>
          ask(body, { keepalive: last }),
        ),
      };
    },
    [],
  );
  /** Let go of a request still under way, and of the last one's error. */
  const cancel = useCallback(() => {
    request.current?.abort();
    setPending(null);
    setError('');
  }, []);
  useEffect(() => () => request.current?.abort(), []);
  const onLeave = useCallback((line: AttemptLine) => {
    leaving.current = line;
    void line.leave();
  }, []);
  return {
    attempt,
    setAttempt,
    pending,
    error,
    open,
    cancel,
    leaving,
    onLeave,
  };
}

const nothing = () => () => {};
/** How the line stands; undefined where a puzzle is played without one. */
export const useLine = (line: AttemptLine | undefined) =>
  useSyncExternalStore(
    line?.watch ?? nothing,
    () => line?.view(),
    () => undefined,
  );

/**
 * Stops the clock whenever the player is not at the puzzle: another app or
 * tab, a locked phone, another page. `onLeave` gets the line once the puzzle
 * is off the screen.
 */
export function useLeaving(
  line: AttemptLine,
  onLeave: (line: AttemptLine) => void,
) {
  useEffect(() => {
    const away = () => {
      if (document.visibilityState === 'hidden') line.pause();
      else line.retry();
    };
    const gone = () => line.pause();
    line.enter();
    // Opened in a tab that nobody looks at yet.
    if (document.visibilityState === 'hidden') line.pause();
    document.addEventListener('visibilitychange', away);
    window.addEventListener('pagehide', gone);
    window.addEventListener('online', line.retry);
    return () => {
      document.removeEventListener('visibilitychange', away);
      window.removeEventListener('pagehide', gone);
      window.removeEventListener('online', line.retry);
      onLeave(line);
    };
  }, [line, onLeave]);
}
