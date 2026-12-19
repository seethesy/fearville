// How a table page uses its connection: where an action goes, and what
// wakes the connection when the page comes back.
import { onLifecycle } from '../native/bridge.ts';
import { tableActionFetch } from './action-fetch.ts';
import type { TableConnection } from './socket-client.ts';
import type { Command } from './types.ts';

const ACTION_ROUTES = ['/api/game', '/api/rite'];

/**
 * Send one table action and answer like `fetch`.
 *
 * It goes over the socket only while the socket is open. Otherwise it is
 * posted over HTTP at once, so nothing waits for a socket that is still
 * connecting, reconnecting or blocked. A `keepalive` request is always
 * posted: it is sent as the page goes away, and only `fetch` outlives the
 * page.
 */
export async function sendTableAction(
  connection: Pick<TableConnection, 'isOpen' | 'send'> | null,
  input: string,
  init: RequestInit,
  post: typeof tableActionFetch = tableActionFetch,
): Promise<Response> {
  if (
    typeof init.body !== 'string' ||
    !ACTION_ROUTES.includes(input) ||
    init.keepalive === true ||
    !connection?.isOpen()
  )
    return post(input, init);
  const id = crypto.randomUUID();
  const command = {
    ...JSON.parse(init.body),
    requestId: id,
    compactRecaps: true,
  } as Command;
  // Over the socket the view arrives once, by push; the ack carries only
  // the result. An HTTP reply includes the view.
  const sent = connection.send({ ...command, viewByPush: true }, id);
  if (!sent) return post(input, { ...init, body: JSON.stringify(command) });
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
}

/**
 * Wake the connection when the page comes back, until the returned function
 * is called.
 *
 * Becoming visible, a native resume and the network returning come from
 * `onLifecycle`; a page restored from the back-forward cache comes from
 * `pageshow`. Each asks the connection to check itself (`resume`), which
 * keeps a socket that answers. Window focus alone says nothing about the
 * socket, so it only wakes a connection that is not open: switching back to
 * a tab or window with a live table changes nothing.
 */
export function wakeOnReturn(
  connection: Pick<TableConnection, 'isOpen' | 'resume'>,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Several of these fire together when a page returns: one resume.
  const wake = () => {
    clearTimeout(timer);
    timer = setTimeout(() => connection.resume(), 0);
  };
  const shown = () => {
    if (!document.hidden) wake();
  };
  const focused = () => {
    if (!document.hidden && !connection.isOpen()) wake();
  };
  const unsubscribe = onLifecycle((event) => {
    if (event === 'resume' || event === 'online') wake();
  });
  window.addEventListener('pageshow', shown);
  window.addEventListener('focus', focused);
  return () => {
    clearTimeout(timer);
    unsubscribe();
    window.removeEventListener('pageshow', shown);
    window.removeEventListener('focus', focused);
  };
}
