import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { FIXTURES, buildFixture } from '../lib/staging/fixtures.ts';
import { DEMO_ACCOUNT, demoStatements } from '../lib/staging/demo.ts';
import { view } from '../lib/game/view.ts';
import {
  eligibleVoters,
  execute,
  nightChoiceTask,
  tasks,
} from '../lib/game/engine.ts';

const expected: Record<string, { phase: string; night?: number }> = {
  lobby: { phase: 'lobby' },
  'lobby-oversized': { phase: 'lobby' },
  'deal-roles': { phase: 'lobby' },
  'night-1': { phase: 'night', night: 1 },
  discovery: { phase: 'discovery' },
  discussion: { phase: 'discussion' },
  nomination: { phase: 'nomination' },
  defense: { phase: 'defense' },
  voting: { phase: 'voting' },
  'day-review': { phase: 'dayReview' },
  'rite-board': { phase: 'night', night: 2 },
  'rite-grid': { phase: 'night', night: 2 },
  'rite-ritual': { phase: 'night', night: 2 },
  'rite-lab': { phase: 'night', night: 2 },
  'ended-traveler': { phase: 'ended' },
  recap: { phase: 'lobby' },
  'hms-night-1': { phase: 'night', night: 1 },
  'hms-discovery': { phase: 'discovery' },
  'night-2-no-rite': { phase: 'night', night: 2 },
  'voting-no-rite': { phase: 'voting' },
  'ended-no-rite': { phase: 'ended' },
};

void test('every UI review fixture reaches its named state as a Sandbox table', () => {
  const now = Date.now();
  assert.equal(new Set(FIXTURES.map((f) => f.code)).size, FIXTURES.length);
  for (const f of FIXTURES) {
    assert.match(f.code, /^[A-Z]{6}$/);
    const g = buildFixture(f.id, now);
    const want = expected[f.id];
    assert.ok(want, f.id);
    assert.equal(g.code, f.code);
    assert.equal(g.sandbox, true, f.id);
    assert.equal(g.phase, want.phase, f.id);
    if (want.night) assert.equal(g.night, want.night, f.id);
    assert.equal(g.players.length, 12);
    assert.equal(
      g.script,
      // 12 seats: both scripts default to Plus (FEAR-35, FEAR-96), except
      // the oversized Standard lobby saved before that cap (FEAR-74).
      f.id.startsWith('hms-')
        ? 'celestialsPlus'
        : f.id === 'lobby-oversized'
          ? 'horrors'
          : 'horrorsPlus',
      f.id,
    );
    if (f.id.startsWith('rite-')) {
      assert.equal(g.rite?.status, 'open', f.id);
      assert.ok(
        g.rite!.squads.every((s) => s.kind === f.id.slice(5)),
        f.id,
      );
    }
    // Host and seat views build without throwing.
    view(g, { id: 'host', host: true }, 1, now, true);
    view(g, { id: g.players[0].id, host: false }, 1, now, true);
  }
  const ended = buildFixture('ended-traveler', now);
  assert.match(ended.winner, /Guardian\) also win/);
  assert.equal(buildFixture('recap', now).recaps?.length, 1);
  // FEAR-65: the Deal roles fixture has an Executioner with no target yet,
  // and the Horror is greyed out as a soft rule.
  const deal = buildFixture('deal-roles', now);
  const exec = deal.players.find((p) => p.role === 'executioner')!;
  assert.ok(exec && !exec.charge);
  assert.ok(deal.players.every((p) => p.role));
  const target = view(deal, { id: 'host', host: true }, 1, now, true)
    .controls.find((c) => c.action === 'start')!
    .fields.find((f) => f.key === 'charge_' + exec.id)!;
  assert.equal(target.value, '');
  assert.ok(
    target.options!.some(
      (o) => o.disabled && o.soft && /is the Horror/.test(o.reason ?? ''),
    ),
  );
  const voting = buildFixture('voting', now);
  assert.ok(Object.keys(voting.active?.votes ?? {}).length > 0);
});

void test('FEAR-74: the oversized Standard lobby asks to switch to Plus, and can', () => {
  const now = Date.now();
  const host = { id: 'host', host: true };
  const g = buildFixture('lobby-oversized', now);
  assert.equal(g.code, 'QAOVER');
  assert.equal(g.script, 'horrors');
  assert.equal(g.players.length, 12);
  assert.ok(g.players.every((p) => p.seat > 0 && !p.role));
  assert.throws(
    () => execute(structuredClone(g), host, { action: 'start' }, now),
    /Horrors of Fearville seats up to 10 players\. Switch to Horrors of Fearville Plus to play with 12\./,
  );
  // Other sizes and scripts are refused.
  assert.throws(() => buildFixture('lobby-oversized', now, { seats: 10 }));
  assert.throws(() =>
    buildFixture('lobby-oversized', now, { script: 'horrorsPlus' }),
  );
  assert.equal(
    buildFixture('lobby-oversized', now, { seats: 14 }).players.length,
    14,
  );
  execute(g, host, { action: 'setScript', script: 'horrorsPlus' }, now);
  assert.equal(g.script, 'horrorsPlus');
});

void test('FEAR-76: the no-rite fixtures reach their state with the Night Rite off', () => {
  const now = Date.now();
  for (const f of FIXTURES.filter((f) => f.id.endsWith('-no-rite'))) {
    const g = buildFixture(f.id, now);
    assert.equal(g.rite?.config.enabled, false, f.id);
    assert.equal(g.rite?.status, 'dormant', f.id);
    assert.deepEqual(g.rite?.plans, [], f.id);
  }
  // Night 2: the Monster's kill is the first open task, with a night choice.
  const night = buildFixture('night-2-no-rite', now);
  const first = tasks(night).find((t) => !t.done)!;
  assert.equal(first.role, 'monster');
  assert.equal(nightChoiceTask(night, first.player)?.key, first.key);
  // Voting: half the table has voted, the rest can still vote.
  const voting = buildFixture('voting-no-rite', now);
  assert.equal(
    Object.keys(voting.active?.votes ?? {}).length,
    Math.floor(eligibleVoters(voting).length / 2),
  );
  // Game end: one winner sentence with the Guardian (FEAR-17).
  assert.match(
    buildFixture('ended-no-rite', now).winner,
    /Guardian\) also win/,
  );
});

void test('FEAR-38: no fixture deals, offers or names a retired Horrors role', () => {
  const now = Date.now();
  const retired = /Bodyguard|Psychic|Sheriff|Researcher/;
  const ids = ['bodyguard', 'psychic', 'sheriff', 'researcher'];
  for (const [script, seats] of [
    ['horrors', 5],
    ['horrors', 10],
    ['horrorsPlus', 12],
    ['horrorsPlus', 18],
  ] as const)
    for (const id of ['night-1', 'discovery'] as const) {
      const g = buildFixture(id, now, { script, seats });
      assert.ok(
        g.players.every((p) => !ids.includes(p.role) && !ids.includes(p.shown)),
        `${script} ${seats}`,
      );
      assert.ok(!g.bluffs.some((b) => ids.includes(b)));
      for (const who of [
        { id: 'host', host: true },
        ...g.players.map((p) => ({ id: p.id, host: false })),
      ])
        assert.doesNotMatch(
          // pendingBodyguard is a legacy view-model field name, not text.
          JSON.stringify(view(g, who, 1, now, true)).replace(
            '"pendingBodyguard":null',
            '',
          ),
          retired,
          `${script} ${seats} ${who.id}`,
        );
    }
});

void test('demo account data is idempotent and creates no sign-in credentials', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('PRAGMA foreign_keys=ON');
    for (const file of readdirSync('drizzle')
      .filter((f) => f.endsWith('.sql'))
      .sort())
      db.exec(readFileSync(`drizzle/${file}`, 'utf8'));
    db.exec(
      "INSERT INTO sessions(code,state,version,created) VALUES ('QALOBY','{}',0,0)",
    );
    db.exec(demoStatements(1000000, 'QALOBY').join('\n'));
    db.exec(demoStatements(2000000, 'QALOBY').join('\n'));
    const n = (sql: string) => db.prepare(sql).get()?.n;
    assert.equal(n('SELECT COUNT(*) AS n FROM accounts'), 7);
    const mine = `'${DEMO_ACCOUNT}'`;
    assert.equal(
      n(
        `SELECT COUNT(*) AS n FROM friendships WHERE status='accepted' AND (requester=${mine} OR addressee=${mine})`,
      ),
      3,
    );
    assert.equal(
      n(`SELECT COUNT(*) AS n FROM friendships WHERE status='pending'`),
      2,
    );
    assert.equal(
      n(`SELECT COUNT(*) AS n FROM friendships WHERE status='blocked'`),
      1,
    );
    assert.equal(
      n(`SELECT COUNT(*) AS n FROM game_players WHERE account=${mine}`),
      3,
    );
    assert.equal(
      n(
        `SELECT COUNT(*) AS n FROM session_invites WHERE recipient=${mine} AND status='pending'`,
      ),
      1,
    );
    assert.equal(
      n(
        `SELECT COUNT(*) AS n FROM storyteller_ratings WHERE storyteller=${mine}`,
      ),
      2,
    );
    for (const table of ['identities', 'account_sessions', 'members'])
      assert.equal(n(`SELECT COUNT(*) AS n FROM ${table}`), 0);
  } finally {
    db.close();
  }
});
