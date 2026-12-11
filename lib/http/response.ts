// Shared JSON responses, error classification and origin check for API routes
// and the GameTable Durable Object. Imports nothing, so unit tests load it directly.

export const SERVER_ERROR = 'Something went wrong. Please try again.';
export const INVALID_JSON = 'The request body is not valid JSON.';
/** Thrown by `limited` and `limitedBy`; returned with status 429. */
export const RATE_LIMITED = 'Too many attempts. Wait a minute and try again.';
const UNAVAILABLE =
  'The session service is temporarily unavailable. Please try again.';
const FORBIDDEN_TEXT: Record<string, string> = {
  FORBIDDEN: 'Admin access required.',
  BANNED: 'This account is banned.',
  ADMIN_GAMEPLAY: 'Admin accounts cannot participate in games.',
  ADMIN_VIEW: 'Admin view is read-only. Exit the admin view to make changes.',
};

export function json(
  data: unknown,
  status = 200,
  headers: Record<string, string> = {},
) {
  return Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store, private',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
}

// Path only: the query string and headers can carry tokens.
function pathOf(where?: Request | string) {
  if (typeof where === 'string') return where;
  if (!where) return 'unknown';
  try {
    return new URL(where.url).pathname;
  } catch {
    return 'unknown';
  }
}

/**
 * Maps a thrown value to a response. A plain `Error` (including
 * `requireThat` failures and subclasses that keep the `Error` name) is a
 * deliberate, player-facing failure. Built-in error types such as
 * `TypeError` and non-`Error` values are server faults: logged once and
 * hidden behind {@link SERVER_ERROR}. Never put hidden information in a
 * deliberate error's message.
 */
export function errorResponse(e: unknown, where?: Request | string) {
  const path = pathOf(where);
  if (!(e instanceof Error)) {
    console.error({ event: 'server_error', path, name: typeof e });
    return json({ error: SERVER_ERROR }, 500);
  }
  const message = e.message;
  if (Object.hasOwn(FORBIDDEN_TEXT, message))
    return json({ error: FORBIDDEN_TEXT[message] }, 403);
  if (message === RATE_LIMITED) return json({ error: message }, 429);
  if (message === 'AUTH')
    return json(
      {
        error:
          'Your session has expired. Join again or open your account’s saved lobbies.',
      },
      401,
    );
  if (message.startsWith('D1_') || message.includes('SQLITE')) {
    console.error({ event: 'database_error', path, name: e.name, message });
    return json({ error: UNAVAILABLE }, 503);
  }
  // JSON.parse and Request.json() throw SyntaxError for a malformed body.
  // Their message quotes the input, so neither it nor the stack is logged.
  if (e.name === 'SyntaxError') {
    console.warn({ event: 'invalid_json', path, name: e.name });
    return json({ error: INVALID_JSON }, 400);
  }
  if (e.name !== 'Error') {
    console.error({
      event: 'server_error',
      path,
      name: e.name,
      message,
      stack: e.stack,
    });
    return json({ error: SERVER_ERROR }, 500);
  }
  return json({ error: message }, 400);
}

/** Rejects a cross-origin `Origin` header. Call first in write handlers. */
export function checkOrigin(r: Request) {
  const origin = r.headers.get('origin');
  if (origin && origin !== new URL(r.url).origin)
    throw Error('Cross-origin requests are not allowed.');
}
