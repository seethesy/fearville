import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allowlisted,
  adminSessionValid,
  ADMIN_SESSION_MS,
} from '../lib/admin/policy.ts';
import { COMMANDS, parseCommand } from '../lib/admin/commands.ts';
import {
  auditValue,
  auditTarget,
  auditParameters,
} from '../lib/admin/audit-value.ts';
void test('admin audit omits hidden game information and credentials recursively', () => {
  const result = auditValue({
    code: 'ABCDEF',
    players: [{ id: 'p', role: 'horror', shown: 'watchman', name: 'Player' }],
    notebooks: { p: 'secret' },
    token: 'secret',
    nested: { nightChoices: { p: 'victim' }, status: 'ended' },
  });
  assert.deepEqual(result, {
    code: 'ABCDEF',
    players: [{ id: 'p' }],
    nested: { status: 'ended' },
  });
  assert.ok(
    !JSON.stringify(auditParameters({ input: 'xp give alice 500' })).includes(
      'alice',
    ),
  );
  assert.notEqual(auditTarget('xp give', 'alice'), 'alice');
});
const email = 'sybertechlabs@gmail.com';
void test('admin requires exact allowlist, Google provenance, current session and verified matching email', () => {
  const now = 10000000;
  const session = {
    role: 'admin',
    googleEmail: email,
    verifiedEmail: email,
    provider: 'google',
    issued: now - 100,
    expires: now + 10000,
  };
  assert.ok(adminSessionValid(session, email, now));
  for (const address of [
    'sybertechlabs+admin@gmail.com',
    'sybertechlabs@gmail.com.evil.test',
    'sybertechlаbs@gmail.com',
    'other@gmail.com',
    '',
  ])
    assert.equal(allowlisted(address, email), false, address);
  assert.ok(allowlisted(email.toUpperCase(), email));
  assert.equal(allowlisted(email, email + ',other@gmail.com'), false);
  assert.equal(adminSessionValid(session, '', now), false);
  for (const change of [
    { role: 'player' },
    { provider: 'apple' },
    { verifiedEmail: null },
    { googleEmail: null },
    { verifiedEmail: 'other@gmail.com' },
    { expires: now },
    { issued: now - ADMIN_SESSION_MS },
    { issued: now + 1 },
    { issued: 0 },
  ])
    assert.equal(
      adminSessionValid({ ...session, ...change }, email, now),
      false,
      JSON.stringify(change),
    );
});
void test('command parser validates typed arguments and never accepts additional commands', () => {
  assert.equal(parseCommand('xp give @alice 500').args.amount, 500);
  assert.equal(
    parseCommand('ban alice repeated harassment').args.reason,
    'repeated harassment',
  );
  for (const input of [
    'xp give alice -1',
    'xp give alice 1.5',
    'xp give alice 1000001',
    'xp give alice Infinity',
    'xp give alice 3 ban bob',
    'help extra',
    'grant',
    'mute alice NaN',
  ])
    assert.throws(() => parseCommand(input), { message: /./ }, input);
  for (const input of [
    'unknown',
    'editors',
    'editor grant alice',
    'text history home.join',
    'text revert home.join 1',
  ])
    assert.throws(
      () => parseCommand(input),
      { message: 'Unknown command. Use help.' },
      input,
    );
  assert.ok(
    COMMANDS.filter((s) => ['ban', 'reset', 'endgame'].includes(s.name)).every(
      (s) => s.confirm,
    ),
  );
});
