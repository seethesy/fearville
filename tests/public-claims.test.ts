// Deliberate public claims in the Village Square of a table the AI
// Storyteller runs: who can make one, what everybody reads, taking one back,
// and that none of it touches the game or needs anyone's agreement.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  claimIssue,
  claimRoles,
  claimsOpen,
  claimText,
  CLAIM_GONE,
  CLAIMS_CLOSED,
  readClaim,
  storedClaim,
  takenBack,
  type PublicClaim,
} from '../lib/game/online/claims.ts';
import { squarePage, TEXT_ID_USED } from '../lib/game/online/square-store.ts';
import { parseTextFrame, parseTextSend } from '../lib/game/online/text.ts';
import { seatId, standardLobby } from '../lib/game/storyteller/fixture.ts';
import { newOnline, uuid } from '../lib/game/types.ts';
import { readingTable } from './reading-table.ts';

const seat = (n: number) => ({ id: seatId(n), host: false });
function day() {
  const g = standardLobby(8, 1, (n) => ['', 'Ada', 'Bo', 'Cy'][n] ?? 'P' + n);
  g.online = newOnline();
  g.phase = 'discussion';
  return g;
}

void test('a claim is a player’s own, by day, at a table the server runs', () => {
  const g = day();
  assert.ok(claimsOpen(g, seat(2)));
  for (const phase of ['lobby', 'night', 'ended'] as const) {
    g.phase = phase;
    assert.ok(!claimsOpen(g, seat(2)), phase);
    assert.equal(
      claimIssue(g, seat(2), { kind: 'role', role: 'doctor' }),
      CLAIMS_CLOSED,
    );
  }
  g.phase = 'voting';
  // The dead talk too.
  g.players[1].alive = g.players[1].publicAlive = false;
  assert.ok(claimsOpen(g, seat(2)));
  assert.ok(!claimsOpen(g, { id: 'host', host: true }));
  assert.ok(!claimsOpen(g, { id: 'watcher', host: false, observer: true }));
  g.players[1].departed = true;
  assert.ok(!claimsOpen(g, seat(2)));
  delete g.automatic;
  assert.ok(!claimsOpen(g, seat(3)));
});

void test('only this game’s roles and the players at the table can be named', () => {
  const g = day();
  const issue = (c: PublicClaim) => claimIssue(g, seat(2), c);
  // Any role of the script, an Evil one included: it is a claim, no fact.
  assert.equal(issue({ kind: 'role', role: 'doctor' }), '');
  assert.equal(issue({ kind: 'role', role: 'monster' }), '');
  for (const role of ['mayor', 'sheriff', 'imp', 'toString'])
    assert.match(issue({ kind: 'role', role }), /role of this game/, role);
  assert.equal(issue({ kind: 'accuse', about: seatId(3) }), '');
  assert.match(issue({ kind: 'accuse', about: seatId(2) }), /another player/);
  assert.equal(issue({ kind: 'defend', about: seatId(2) }), '');
  assert.match(issue({ kind: 'defend', about: 'nobody' }), /at the table/);
  g.players[2].departed = true;
  assert.match(issue({ kind: 'accuse', about: seatId(3) }), /at the table/);
  assert.ok(claimRoles('horrors', 8).every((r) => r.id !== 'mayor'));
});

void test('the table writes the sentence', () => {
  const name = (id: string) => ({ s2: 'Bo', s3: 'Cy' })[id] ?? '?';
  assert.deepEqual(
    (
      [
        { kind: 'role', role: 'doctor' },
        { kind: 'accuse', about: 's3' },
        { kind: 'defend', about: 's3' },
        { kind: 'defend', about: 's2' },
      ] satisfies PublicClaim[]
    ).map((c) => claimText(c, 's2', name)),
    [
      'I am the Doctor.',
      'I think Cy is Evil.',
      'I do not think Cy is Evil.',
      'I am not Evil.',
    ],
  );
  assert.equal(
    claimText({ kind: 'retract', of: 'm' }, 's2', name, 'I am the Doctor.'),
    'I take back what I said: “I am the Doctor.”',
  );
});

void test('a value that is no claim is refused, and a kept one that cannot be read is plain words', () => {
  for (const value of [
    null,
    'role',
    {},
    { kind: 'role' },
    { kind: 'accuse', about: 7 },
    { kind: 'kill', about: 's1' },
    { kind: 'retract', of: '' },
    { kind: 'role', role: 'x'.repeat(65) },
  ])
    assert.equal(readClaim(value), null);
  assert.deepEqual(
    readClaim({ kind: 'role', role: 'doctor', from: 's9', action: 'vote' }),
    { kind: 'role', role: 'doctor' },
  );
  assert.equal(storedClaim('{not json'), null);
  assert.equal(storedClaim(null), null);

  const frame = {
    type: 'text',
    channel: 'square',
    transcript: 't',
    id: uuid(),
    text: 'I am the Monster',
    claim: { kind: 'role', role: 'doctor' },
  };
  // Words sent beside a claim are not the claim's words.
  assert.equal(parseTextSend(frame).text, '');
  assert.throws(
    () => parseTextSend({ ...frame, channel: 'house:1' }),
    /cannot be made/,
  );
  assert.throws(
    () => parseTextSend({ ...frame, claim: { kind: 'nominate' } }),
    /cannot be made/,
  );
  const message = { id: 'a', seq: 1, from: 's1', text: 'x', at: 1 };
  const delivery = { type: 'text', channel: 'square', transcript: 't' };
  assert.ok(
    parseTextFrame({
      ...delivery,
      message: { ...message, claim: { kind: 'role', role: 'doctor' } },
    }),
  );
  assert.equal(
    parseTextFrame({ ...delivery, message: { ...message, claim: 'x' } }),
    null,
  );
});

void test('only the speaker’s own taking back counts', () => {
  const of = (id: string, from: string, claim: PublicClaim) => ({
    id,
    from,
    claim,
  });
  assert.deepEqual(
    [
      ...takenBack([
        of('1', 's1', { kind: 'role', role: 'doctor' }),
        of('2', 's2', { kind: 'role', role: 'judge' }),
        of('3', 's1', { kind: 'retract', of: '2' }),
        of('4', 's1', { kind: 'retract', of: '1' }),
      ]),
    ],
    ['1'],
  );
});

void test('at a live table a claim is a message with the speaker, the time and the words of the table', async () => {
  // Nobody was asked to agree to anything here.
  const t = await readingTable({ reads: 'off', guests: [2] });
  assert.deepEqual(await t.start([], false), []);
  await t.day();
  t.socketOf(3);
  const before = structuredClone(t.game());
  const version = t.inside.meta!.version;
  const id = uuid();
  // A guest claims as anyone does.
  const said = await t.say(2, { kind: 'role', role: 'doctor' }, id);
  assert.equal(said.ok, true);
  const { seq, at, ...message } = said.message!;
  assert.ok(seq > 0 && at > 0);
  assert.deepEqual(message, {
    id,
    from: seatId(2),
    text: 'I am the Doctor.',
    claim: { kind: 'role', role: 'doctor' },
  });
  assert.deepEqual(t.heard(3), [said.message]);
  // The game did not move: a claim is no action.
  assert.deepEqual(t.game(), before);
  assert.equal(t.inside.meta!.version, version);

  // Sent again after a rename it is the same claim, passed on once.
  t.game().players[1].name = 'Renamed';
  const again = await t.say(2, { kind: 'role', role: 'doctor' }, id);
  assert.deepEqual(again.message, said.message);
  assert.equal(t.heard(3).length, 1);
  // The same id with another claim, or as plain words, is refused.
  for (const other of [
    { kind: 'role', role: 'judge' } as const,
    'I am the Doctor.',
  ])
    assert.equal((await t.say(2, other, id)).error, TEXT_ID_USED);

  const page = await squarePage(t.db, t.game().online!.transcript);
  assert.deepEqual(page.items, [said.message]);
});

void test('a claim is taken back once, by its own speaker', async () => {
  const t = await readingTable();
  await t.start([], false);
  await t.day();
  const claim = await t.say(4, { kind: 'accuse', about: seatId(5) });
  const plain = await t.say(4, 'just words');
  const back = { kind: 'retract', of: claim.message!.id } as const;
  // Not by another seat, not plain words, not something never said.
  assert.equal((await t.say(5, back)).error, CLAIM_GONE);
  for (const id of [plain.message!.id, uuid()])
    assert.equal(
      (await t.say(4, { kind: 'retract', of: id })).error,
      CLAIM_GONE,
    );

  const id = uuid();
  const taken = await t.say(4, back, id);
  assert.equal(
    taken.message!.text,
    'I take back what I said: “I think Seat 5 is Evil.”',
  );
  // A retry is the same taking back; another one finds nothing left.
  assert.deepEqual((await t.say(4, back, id)).message, taken.message);
  assert.equal((await t.say(4, back)).error, CLAIM_GONE);
  assert.equal((await t.say(4, { kind: 'retract', of: id })).error, CLAIM_GONE);
  // Both stay in what was said, in order.
  assert.deepEqual(
    (await squarePage(t.db, t.game().online!.transcript)).items.map(
      (m) => m.claim?.kind,
    ),
    ['accuse', undefined, 'retract'],
  );
});

void test('at night, from a house or while muted nothing is claimed', async () => {
  const t = await readingTable();
  await t.start([], false);
  const claim = { kind: 'role', role: 'judge' } as const;
  assert.equal((await t.say(2, claim)).ok, false);
  await t.day('discovery');
  await t.act(2, { action: 'enterOwnHouse' });
  assert.ok(t.game().online!.visits[seatId(2)]);
  assert.equal((await t.say(2, claim)).ok, false);
  await t.run("UPDATE accounts SET muted_until=9e15 WHERE id='account-3'");
  t.inside.dropSeats();
  const muted = await t.say(3, claim);
  assert.deepEqual([muted.ok, muted.muted], [false, true]);
});
