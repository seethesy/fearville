import test from 'node:test';
import assert from 'node:assert/strict';
import {
  errorResponse,
  INVALID_JSON,
  SERVER_ERROR,
} from '../lib/http/response.ts';

function requireThat(ok: unknown, message: string) {
  if (!ok) throw new Error(message);
}

// Captures console.error and console.warn while `run` executes.
async function logs(run: () => Promise<void> | void) {
  const lines: unknown[][] = [];
  const error = console.error,
    warn = console.warn;
  console.error = (...args: unknown[]) => void lines.push(args);
  console.warn = (...args: unknown[]) => void lines.push(args);
  try {
    await run();
  } finally {
    console.error = error;
    console.warn = warn;
  }
  return lines;
}

async function body(response: Response) {
  return ((await response.json()) as { error: string }).error;
}

const request = new Request('https://fearville.test/api/game?pov=p2', {
  method: 'POST',
  headers: { authorization: 'Bearer secret-token' },
});

void test('unexpected TypeError returns 500 with generic text and one log entry', async () => {
  let response!: Response;
  const lines = await logs(() => {
    try {
      const value = undefined as unknown as { role: string };
      void value.role;
    } catch (e) {
      response = errorResponse(e, request);
    }
  });
  assert.equal(response.status, 500);
  assert.equal(await body(response), SERVER_ERROR);
  assert.equal(response.headers.get('cache-control'), 'no-store, private');
  assert.equal(lines.length, 1);
  const entry = lines[0][0] as Record<string, unknown>;
  assert.equal(entry.path, '/api/game');
  assert.equal(entry.name, 'TypeError');
  assert.match(String(entry.message), /role/);
  assert.match(String(entry.stack), /TypeError/);
  assert.ok(!JSON.stringify(lines).includes('secret-token'));
  assert.ok(!JSON.stringify(lines).includes('pov=p2'));
});

void test('other unexpected errors and thrown non-errors are hidden', async () => {
  const lines = await logs(async () => {
    for (const e of [
      new RangeError('Invalid array length'),
      new ReferenceError('missing is not defined'),
      'Drunk is the Imp',
      { role: 'Imp' },
    ]) {
      const response = errorResponse(e, '/api/rite');
      assert.equal(response.status, 500);
      assert.equal(await body(response), SERVER_ERROR);
    }
  });
  assert.equal(lines.length, 4);
  assert.ok(!JSON.stringify(lines).includes('Imp'));
});

void test('failed requireThat keeps 400 and its own message without logging', async () => {
  const lines = await logs(async () => {
    try {
      requireThat(false, 'Choose an action.');
    } catch (e) {
      const response = errorResponse(e, request);
      assert.equal(response.status, 400);
      assert.equal(await body(response), 'Choose an action.');
    }
  });
  assert.equal(lines.length, 0);
});

void test('Error subclasses that keep the Error name stay player-facing', async () => {
  class CodedError extends Error {}
  const response = errorResponse(new CodedError('insufficient_trust'));
  assert.equal(response.status, 400);
  assert.equal(await body(response), 'insufficient_trust');
});

void test('AUTH, FORBIDDEN, BANNED and ADMIN_* keep their status and text', async () => {
  const lines = await logs(async () => {
    const auth = errorResponse(Error('AUTH'), request);
    assert.equal(auth.status, 401);
    assert.match(await body(auth), /session has expired/);
    for (const [message, text] of [
      ['FORBIDDEN', 'Admin access required.'],
      ['BANNED', 'This account is banned.'],
      ['ADMIN_GAMEPLAY', 'Admin accounts cannot participate in games.'],
      [
        'ADMIN_VIEW',
        'Admin view is read-only. Exit the admin view to make changes.',
      ],
    ]) {
      const response = errorResponse(Error(message), request);
      assert.equal(response.status, 403);
      assert.equal(await body(response), text);
    }
  });
  assert.equal(lines.length, 0);
});

void test('D1 and SQLite errors return 503 with generic text and one log entry', async () => {
  for (const message of [
    'D1_ERROR: no such table: members',
    'Error: SQLITE_BUSY: database is locked',
  ]) {
    let response!: Response;
    const lines = await logs(() => {
      response = errorResponse(Error(message), request);
    });
    assert.equal(response.status, 503);
    assert.equal(
      await body(response),
      'The session service is temporarily unavailable. Please try again.',
    );
    assert.equal(lines.length, 1);
    assert.equal((lines[0][0] as Record<string, unknown>).path, '/api/game');
  }
});

void test('malformed JSON body returns 400 with a fixed message and no body text', async () => {
  let response!: Response;
  const lines = await logs(async () => {
    try {
      JSON.parse('{"action":"vote","token":"secret-token"');
    } catch (e) {
      response = errorResponse(e, request);
    }
    try {
      await new Request('https://fearville.test/api/game', {
        method: 'POST',
        body: 'not json secret-token',
      }).json();
    } catch (e) {
      const parsed = errorResponse(e, request);
      assert.equal(parsed.status, 400);
      assert.equal(await body(parsed), INVALID_JSON);
    }
  });
  assert.equal(response.status, 400);
  assert.equal(await body(response), INVALID_JSON);
  assert.ok(!JSON.stringify(lines).includes('secret-token'));
});
