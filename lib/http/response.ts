// Shared JSON responses, error classification and origin check for API routes
// and the GameTable Durable Object. Imports nothing, so unit tests load it directly.

export const SERVER_ERROR = 'Server error. Try again.';
export const INVALID_JSON = 'The request body is not valid JSON.';
/** Thrown by `limited` and `limitedBy`; returned with status 429. */
export const RATE_LIMITED = 'Too many attempts. Wait a minute and try again.';
const UNAVAILABLE =
  'The session service is temporarily unavailable. Please try again.';
/**
 * A deliberate, player-facing failure: its message goes to the client with
 * `status` (400 unless given) and, when given, a machine-readable `code`.
 * Every other `Error` is a server fault. The class is recognised by `name`,
 * which survives a Durable Object RPC call along with `status` and `code`,
 * so a refusal thrown inside the table object keeps its meaning in the
 * Worker that called it.
 */
export class UserError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status = 400, code?: string) {
    super(message);
    this.name = 'UserError';
    this.status = status;
    if (code) this.code = code;
  }
}

/** Throws a {@link UserError} with `message` unless `ok` holds. */
export function requireThat(ok: unknown, message: string): asserts ok {
  if (!ok) throw new UserError(message);
}

function isUserError(e: Error): e is UserError {
  return e instanceof UserError || e.name === 'UserError';
}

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
 * Maps a thrown value to a response. A {@link UserError} (including
 * `requireThat` failures) is a deliberate, player-facing failure that
 * returns its own message and status. The fixed codes `AUTH`, `FORBIDDEN`,
 * `BANNED`, `ADMIN_*` and {@link RATE_LIMITED} map to their own status and
 * text. Anything else is a server fault: logged once with a request ID and
 * hidden behind {@link SERVER_ERROR}. Never put hidden information in a
 * deliberate error's message. Every error body carries the `requestId`.
 */
export function errorResponse(e: unknown, where?: Request | string) {
  const path = pathOf(where);
  const requestId = crypto.randomUUID();
  const serverError = (entry: Record<string, unknown>) => {
    console.error({ event: 'server_error', requestId, path, ...entry });
    return json({ error: SERVER_ERROR, code: 'SERVER_ERROR', requestId }, 500);
  };
  if (!(e instanceof Error)) return serverError({ name: typeof e });
  const message = e.message;
  if (Object.hasOwn(FORBIDDEN_TEXT, message))
    return json({ error: FORBIDDEN_TEXT[message], requestId }, 403);
  if (message === RATE_LIMITED) return json({ error: message, requestId }, 429);
  if (message === 'AUTH')
    return json(
      {
        error:
          'Your session has expired. Join again or open your account’s saved lobbies.',
        requestId,
      },
      401,
    );
  if (message.startsWith('D1_') || message.includes('SQLITE')) {
    console.error({
      event: 'database_error',
      requestId,
      path,
      name: e.name,
      message,
    });
    return json({ error: UNAVAILABLE, requestId }, 503);
  }
  // JSON.parse and Request.json() throw SyntaxError for a malformed body.
  // Their message quotes the input, so neither it nor the stack is logged.
  if (e.name === 'SyntaxError') {
    console.warn({ event: 'invalid_json', requestId, path, name: e.name });
    return json({ error: INVALID_JSON, requestId }, 400);
  }
  if (isUserError(e))
    return json(
      {
        error: message,
        ...(typeof e.code === 'string' ? { code: e.code } : {}),
        requestId,
      },
      userStatus(e.status),
    );
  return serverError({ name: e.name, message, stack: e.stack });
}

// A deliberate error answers with a client status; anything else is 400.
function userStatus(status: unknown) {
  return typeof status === 'number' &&
    Number.isInteger(status) &&
    status >= 400 &&
    status < 500
    ? status
    : 400;
}

/** Rejects a cross-origin `Origin` header. Call first in write handlers. */
export function checkOrigin(r: Request) {
  const origin = r.headers.get('origin');
  if (origin && origin !== new URL(r.url).origin)
    throw new UserError('Cross-origin requests are not allowed.');
}
