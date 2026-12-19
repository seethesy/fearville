import test from 'node:test';
import assert from 'node:assert/strict';
import {
  boundedText,
  callbackFailure,
} from '../lib/accounts/callback-safety.ts';
import { UserError } from '../lib/http/response.ts';

async function logs(run: () => Promise<void> | void) {
  const lines: unknown[][] = [];
  const error = console.error;
  console.error = (...args: unknown[]) => void lines.push(args);
  try {
    await run();
  } finally {
    console.error = error;
  }
  return lines;
}

const post = (body: BodyInit, headers: Record<string, string> = {}) =>
  new Request('https://fearville.test/api/accounts/callback/apple', {
    method: 'POST',
    body,
    headers,
  });

void test('a form body within the cap is read whole', async () => {
  assert.equal(
    await boundedText(post('state=abc&code=xyz'), 64),
    'state=abc&code=xyz',
  );
  assert.equal(
    await boundedText(
      new Request('https://fearville.test/', { method: 'POST' }),
      64,
    ),
    '',
  );
});

void test('an oversized body is refused with 413 by its length or its bytes', async () => {
  const declared = post('x'.repeat(10), { 'content-length': '100000' });
  await assert.rejects(boundedText(declared, 64), (e: unknown) => {
    assert.ok(e instanceof UserError);
    assert.equal(e.status, 413);
    return true;
  });
  // A stream with no declared length is cut off once it passes the cap.
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(new Uint8Array(32));
    },
  });
  await assert.rejects(
    boundedText(
      new Request('https://fearville.test/', {
        method: 'POST',
        body: stream,
        duplex: 'half',
      } as RequestInit),
      64,
    ),
    (e: unknown) => e instanceof UserError && e.status === 413,
  );
});

void test('deliberate sign-in refusals keep their message, unlogged', async () => {
  const lines = await logs(() => {
    assert.equal(
      callbackFailure(
        new UserError('Sign-in was canceled or declined.'),
        '/cb',
      ),
      'Sign-in was canceled or declined.',
    );
    // A refusal from a Durable Object call keeps its name, not its class.
    assert.equal(
      callbackFailure(
        Object.assign(new Error('Your account no longer exists.'), {
          name: 'UserError',
        }),
        '/cb',
      ),
      'Your account no longer exists.',
    );
    const claim = Object.assign(new Error('unexpected "aud" claim value'), {
      code: 'ERR_JWT_CLAIM_VALIDATION_FAILED',
    });
    assert.equal(
      callbackFailure(claim, '/cb'),
      'Your provider identity could not be verified. Please start again.',
    );
  });
  assert.equal(lines.length, 0);
});

void test('an unexpected fault is logged and redirects with generic text', async () => {
  const faults = [
    new TypeError('fetch failed: connect ECONNREFUSED 10.0.0.1'),
    Object.assign(new Error('JWKS request timed out'), {
      code: 'ERR_JWKS_TIMEOUT',
    }),
    new Error('D1_ERROR: internal detail'),
  ];
  const lines = await logs(() => {
    for (const fault of faults) {
      const text = callbackFailure(fault, '/api/accounts/callback/google');
      assert.equal(text, 'Sign-in failed. Please start again.');
      assert.ok(!text.includes('detail') && !text.includes('10.0.0.1'));
    }
  });
  assert.equal(lines.length, faults.length);
  const entry = lines[0][0] as Record<string, unknown>;
  assert.equal(entry.event, 'server_error');
  assert.equal(entry.path, '/api/accounts/callback/google');
  assert.match(String(entry.requestId), /^[0-9a-f-]{36}$/);
});
