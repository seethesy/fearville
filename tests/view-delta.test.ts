// FEAR-85: socket pushes carry per-viewer changes instead of whole views.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { applyDelta, diffView } from '../lib/game/view-delta.ts';
import { newGame, newPlayer, type Actor } from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import { execute, setPhase } from '../lib/game/engine.ts';

const json = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

// A small deterministic random source, so failures reproduce.
function random(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
}
function mutate(value: unknown, next: () => number, depth = 0): unknown {
  const r = next();
  if (Array.isArray(value)) {
    const copy = value.map((v) =>
      next() < 0.3 ? mutate(v, next, depth + 1) : v,
    );
    if (r < 0.2) copy.push({ added: Math.floor(next() * 100) });
    else if (r < 0.35 && copy.length)
      copy.splice(Math.floor(next() * copy.length), 1);
    else if (r < 0.45) copy.unshift('front');
    return copy;
  }
  if (value && typeof value === 'object') {
    const copy: Record<string, unknown> = { ...value };
    for (const key of Object.keys(copy))
      if (next() < 0.3) copy[key] = mutate(copy[key], next, depth + 1);
    if (r < 0.2)
      copy['k' + Math.floor(next() * 50)] = depth < 3 ? { x: [1, 2] } : 5;
    if (r > 0.85) delete copy[Object.keys(copy)[0]];
    return copy;
  }
  if (r < 0.1) return { replaced: true };
  if (r < 0.2) return [value];
  return typeof value === 'number' ? value + 1 : String(value) + '!';
}

void test('applying a change always reproduces the newer view', () => {
  const next = random(7);
  let a: unknown = {
    phase: 'day',
    players: [
      { id: 'a', alive: true, votes: [1] },
      { id: 'b', alive: false },
    ],
    messages: [{ id: 1, text: 'hi' }],
    active: null,
  };
  for (let round = 0; round < 500; round++) {
    const b = json(mutate(a, next));
    const ops = json(diffView(a, b));
    const before = JSON.stringify(a);
    assert.deepEqual(applyDelta(a, ops), b, `round ${round}`);
    assert.equal(JSON.stringify(a), before, 'the base is never modified');
    a = b;
  }
});

void test('unchanged parts keep their identity', () => {
  const a = json({
    players: [{ id: 'a' }, { id: 'b' }],
    messages: [{ id: 1 }],
    settings: { x: 1 },
  });
  const b = json({ ...a, messages: [...a.messages, { id: 2 }] });
  const applied = applyDelta(a, json(diffView(a, b)));
  assert.equal(applied.players, a.players);
  assert.equal(applied.settings, a.settings);
  assert.notEqual(applied.messages, a.messages);
  assert.equal(applied.messages[0], a.messages[0]);
  assert.deepEqual(applied, b);
});

void test('a change that does not fit the held view throws', () => {
  const ops = diffView({ list: [1, 2, 3] }, { list: [1, 2, 3, 4] });
  assert.throws(() => applyDelta({ list: 'gone' }, ops));
  assert.throws(() =>
    applyDelta({ list: [1] }, [
      { op: 'splice', path: ['list'], start: 3, remove: 1, items: [] },
    ]),
  );
});

void test('one vote at an 18-player table sends at least 80% fewer bytes', () => {
  const g = newGame('123456', 'Host');
  g.gameStartedAt = 1;
  g.script = 'horrorsPlus';
  g.players = Array.from({ length: 18 }, (_, i) => ({
    ...newPlayer(`Player ${i}`, i + 1),
    role: i === 17 ? 'monster' : 'watchman',
    shown: i === 17 ? 'monster' : 'watchman',
  }));
  g.messages = g.players.flatMap((p, i) =>
    Array.from({ length: 6 }, (_, j) => ({
      id: randomUUID(),
      to: j % 2 ? 'all' : p.id,
      from: j % 2 ? p.id : 'host',
      kind: j % 2 ? 'chat' : 'info',
      text: `Message ${i}-${j} with some ordinary table talk in it.`,
      at: i * 10 + j,
    })),
  );
  g.phase = 'nomination';
  g.day = 2;
  const host: Actor = { id: 'host', host: true };
  const seats: Actor[] = [
    host,
    ...g.players.map((p) => ({ id: p.id, host: false })),
  ];
  const now = Date.now();
  execute(g, seats[1], { action: 'nominate', target: g.players[17].id }, now);
  setPhase(g, 'voting', now, 300);
  const before = seats.map((a) => json(view(g, a, 5, now, false, true)));
  execute(
    g,
    seats[2],
    { action: 'vote', ballot: g.active!.id, yes: true },
    now + 1,
  );
  const after = seats.map((a) => json(view(g, a, 6, now + 2, false, true)));
  let full = 0,
    changes = 0;
  after.forEach((data, i) => {
    full += JSON.stringify({
      type: 'view',
      version: 6,
      serverNow: now + 2,
      data,
    }).length;
    const ops = diffView(before[i], data);
    changes += JSON.stringify({
      type: 'delta',
      version: 6,
      base: 5,
      serverNow: now + 2,
      ops,
    }).length;
    assert.deepEqual(applyDelta(before[i], json(ops)), data);
  });
  assert.ok(changes <= full * 0.2, `${changes} of ${full} bytes`);
});
