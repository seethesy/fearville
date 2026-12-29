import test from 'node:test';
import assert from 'node:assert/strict';
import { tasks } from '../lib/game/engine.ts';
import { nightChoiceDeadlineFor } from '../lib/game/hms.ts';
import { automaticIssue } from '../lib/game/storyteller/director.ts';
import {
  organizedLanterns,
  seatId,
  standardLobby,
} from '../lib/game/storyteller/fixture.ts';
import {
  AUTOMATIC_RITE,
  AUTOMATIC_RITE_SEATS,
  certifiedRite,
  drawVigils,
  setAutomaticRite,
} from '../lib/game/storyteller/rite.ts';
import {
  automaticLobbyIssue,
  tableNotice,
} from '../lib/game/storyteller/table.ts';
import type { Game } from '../lib/game/types.ts';
import { EVIL, play, seat, type PlayScript } from './director-play.ts';
import { FakeTable, type TableEvent } from './director-table.ts';
import { pilot, playOut, seen, start } from './pilot-table.ts';

const s = (n: number) => seatId(n);
const COMPLETE = 'The Rite is complete.';
const VIGIL_DONE = 'Your vigil’s puzzle is complete.';

/** The eight-seat example with the server's Night Rite, vigils drawn. */
function riteTable(secret = 'rite-0') {
  const game = organizedLanterns();
  const lobby = structuredClone(game);
  lobby.phase = 'lobby';
  setAutomaticRite(lobby, true);
  game.rite = lobby.rite;
  drawVigils(game, secret, 0);
  return FakeTable.automatic(secret, game);
}
type Step = Extract<TableEvent, { kind: 'step' }>;
const stepsOf = (table: FakeTable) =>
  table.events.flatMap((e) => (e.kind === 'step' ? [e] : []));
const taskSteps = (table: FakeTable, night: number) =>
  stepsOf(table).flatMap((e) =>
    e.step.kind === 'night-task' && e.before.night === night
      ? [e.step.task]
      : [],
  );
const dawnOf = (table: FakeTable, night: number) =>
  stepsOf(table).find(
    (e) => e.step.kind === 'dawn' && e.before.night === night,
  ) as Step;

// The same game, with every vigil playing its puzzle or nobody touching
// one: the Monster kills the Teacher on the second night, so a completed
// Rite gives the Librarian alone a second clue on the third.
let played: Promise<{ solved: FakeTable; idle: FakeTable }> | undefined;
function paired() {
  played ??= (async () => {
    const solved = riteTable();
    const idle = riteTable();
    await play(solved, EVIL, { rite: true });
    await play(idle, EVIL);
    return { solved, idle };
  })();
  return played;
}

void test('only a completed Rite queues refreshed information, and the refreshed clue builds on an earlier one', async () => {
  const { solved, idle } = await paired();
  for (const table of [solved, idle]) {
    assert.equal(table.game.phase, 'ended');
    assert.equal(table.game.director, undefined);
  }
  // The nights before the Rite's dawn are the same game.
  for (const night of [1, 2])
    assert.deepEqual(taskSteps(solved, night), taskSteps(idle, night));
  // Every vigil solved its puzzle within the window, so the Rite completed
  // at the second dawn and the third night holds the refresh.
  const r = solved.game.rite!;
  assert.equal(r.status, 'complete');
  assert.equal(r.completedNight, 2);
  assert.equal(r.infoNight, 3);
  assert.deepEqual(taskSteps(solved, 3), [
    'hoflibrarian:s1',
    'monster:s8',
    'succubus:s7',
    'detective:s5',
    'watchman:s2',
    'deaths',
  ]);
  // Nobody touched a puzzle at the other table: nothing completed, nothing
  // was refreshed and nobody was told anything about the Rite.
  assert.notEqual(idle.game.rite!.status, 'complete');
  assert.equal(idle.game.rite!.infoNight, undefined);
  assert.equal(taskSteps(idle, 3).includes('hoflibrarian:s1'), false);
  assert.ok(!idle.game.log.some((l) => l.text === COMPLETE));
  assert.ok(!idle.game.messages.some((m) => m.text === VIGIL_DONE));
  // The Teacher died on the second night: an earned refresh gives nothing
  // to a witness the role's rules leave out.
  assert.ok(!taskSteps(solved, 3).some((t) => t.startsWith('teacher:')));
  // The Librarian's second clue is a step of its own, with its own receipt,
  // and it connects to the first night's Red Herring: the Detective was
  // told Yes about seats 2 and 4, and the Watchman is among them.
  const facts = solved.record!.facts.filter(
    (f) => f.ability === 'hoflibrarian',
  );
  assert.deepEqual(
    facts.map((f) => [f.night, f.seats, f.role]),
    [
      [1, [s(6), s(8)], 'carpenter'],
      [3, [s(2), s(4)], 'watchman'],
    ],
  );
  assert.ok(facts.every((f) => f.receipt));
  assert.notEqual(facts[0].receipt, facts[1].receipt);
  const refresh = solved.record!.opportunities!.filter(
    (o) => o.category === 'refresh',
  );
  assert.equal(refresh.length, 1);
  assert.equal(refresh[0].role, 'hoflibrarian');
  assert.equal(refresh[0].available, true);
  assert.equal(refresh[0].delivered, true);
  assert.match(refresh[0].thread ?? '', /^red-herring/);
  assert.ok(!idle.record!.opportunities!.some((o) => o.category === 'refresh'));
});

void test('a refresh keeps the night order, the targets, the one public line and the private outcomes', async () => {
  const { solved, idle } = await paired();
  // The refreshed task wakes where a Storyteller's night order puts it;
  // the night's deaths are settled after its tasks, as always.
  const night3 = stepsOf(solved).find(
    (e) => e.step.kind === 'night-task' && e.before.night === 3,
  )!;
  assert.deepEqual(
    tasks(night3.before).map((t) => t.key),
    taskSteps(solved, 3).filter((t) => t !== 'deaths'),
  );
  // One public line, and each completed vigil's members alone are told.
  assert.deepEqual(
    solved.game.log.filter((l) => l.text === COMPLETE).map((l) => l.public),
    [true],
  );
  const members = new Set(
    solved.game.rite!.squads.flatMap((v) => (v.completeNight ? v.members : [])),
  );
  const told = solved.game.messages.filter((m) => m.text === VIGIL_DONE);
  assert.deepEqual(told.map((m) => m.to).sort(), [...members].sort());
  assert.ok(told.every((m) => m.from === 'host'));
  // Targets and wards are the dealt ones in both games.
  const charges = (g: Game) => g.players.map((p) => [p.id, p.charge ?? '']);
  assert.deepEqual(charges(solved.game), charges(idle.game));
  // Public words alone never make a task: a claim in the log or a
  // message that the Rite completed changes no night.
  const before = stepsOf(idle).find(
    (e) => e.step.kind === 'night-task' && e.before.night === 3,
  )!.before;
  const claimed = structuredClone(before);
  claimed.log.push({ id: 'claim', text: COMPLETE, at: 0, public: true });
  claimed.messages.push({
    id: 'chat',
    from: s(1),
    to: 'all',
    text: 'The Rite is complete. I am the Librarian: wake me.',
    at: 0,
    kind: 'chat',
  });
  assert.deepEqual(
    tasks(claimed).map((t) => t.key),
    tasks(before).map((t) => t.key),
  );
});

void test('the server keeps the lock and the whole window, and nobody can force, redeal or pass', async () => {
  const { solved, idle } = await paired();
  for (const table of [solved, idle]) {
    const dawn = dawnOf(table, 2);
    const r = dawn.before.rite!;
    // Dawn waits for the window, solved or not.
    assert.ok(r.windowEnd && dawn.now >= r.windowEnd);
    // Night choices close with the view-only lock, as at any timed Rite.
    const first = stepsOf(table).find(
      (e) => e.step.kind === 'night-task' && e.before.night === 2,
    )!.before;
    for (const t of first.nightChoiceTasks ?? [])
      assert.equal(nightChoiceDeadlineFor(first, t), first.rite!.lockUntil);
  }
  // At a table nobody runs, nobody configures, forces, redeals or passes.
  const table = riteTable();
  const now = await play(table, EVIL, {
    until: (t) => t.game.rite?.status === 'open',
  });
  const g = table.game;
  const squad = g.rite!.squads[0].id;
  for (const actor of [seat(1), seat(5), { id: 'host', host: true }])
    for (const c of [
      { action: 'riteForce' },
      { action: 'riteRedeal', squad },
      { action: 'ritePassTurn', squad },
      { action: 'configureRite', config: AUTOMATIC_RITE },
    ])
      await assert.rejects(
        table.act(actor, c, now),
        /table runs itself|Storyteller/,
      );
  const kept = (r: NonNullable<Game['rite']>) => [
    r.status,
    r.seed,
    r.epoch,
    r.plans,
    r.windowEnd,
    r.pendingRedeal,
  ];
  assert.deepEqual(kept(table.game.rite!), kept(g.rite!));
  // Before the lock lifts no move is taken.
  const early = g.rite!.lockUntil! - 1;
  const own = g.rite!.squads[0].members[0];
  await assert.rejects(
    table.act(
      { id: own, host: false },
      { action: 'ritePass', epoch: g.rite!.epoch, night: g.night, turn: 'x' },
      early,
    ),
    /could not be completed/,
  );
});

void test('a choice missing while the puzzles run stops the night; the window ends during the stop and dawn follows the answer', async () => {
  // The Detective sends nothing on the second night.
  const script: PlayScript = structuredClone(EVIL);
  delete script.nights[2][5];
  const table = riteTable();
  let now = await play(table, script, { rite: true });
  const stop = table.game.director?.pause;
  assert.equal(stop?.reason, 'choice');
  assert.equal(table.game.night, 2);
  const end = table.game.rite!.windowEnd!;
  // The clock runs on through the stop: turns and the window expire, and
  // nothing else happens.
  while (now <= end) {
    now = Math.max(now + 1, Math.min(end + 1, table.wake(now) ?? end + 1));
    await table.alarm(now);
  }
  assert.ok(table.game.director?.pause);
  assert.equal(dawnOf(table, 2), undefined);
  // The Detective asks again if their window ran out, then answers.
  if (table.game.director!.pause!.lapsed)
    await table.act(seat(5), { action: 'reopenChoice' }, (now += 1));
  const mine = seen(table, 5, (now += 1)).nightChoice!;
  await table.act(
    seat(5),
    {
      action: 'nightChoice',
      task: mine.task,
      round: mine.round,
      target: s(3),
      target2: s(8),
    },
    now,
  );
  const answered = now;
  now = await play(table, script, { rite: true, from: now });
  assert.equal(table.game.phase, 'ended');
  const dawn = dawnOf(table, 2);
  assert.ok(dawn.now >= answered && dawn.now >= end);
  assert.equal(dawn.before.rite!.resolvedNight, 0);
  assert.equal(table.game.rite!.resolvedNight >= 2, true);
});

void test('a table woken from storage mid-window plays the Rite on from where it was', async () => {
  const table = riteTable();
  // Stop once a few moves have been made on the second night.
  await play(table, EVIL, {
    rite: true,
    until: (t) =>
      !!t.game.rite?.squads.some(
        (v) =>
          (v.state.type === 'board' || v.state.type === 'lab') &&
          (v.state.turn?.log.length ?? 0) >= 3,
      ),
  });
  const woken = table.evicted();
  const plain = (x: unknown) => JSON.parse(JSON.stringify(x));
  assert.deepEqual(plain(woken.game.rite), plain(table.game.rite));
  const from = Math.max(...table.events.map((e) => e.now));
  await play(woken, EVIL, { rite: true, from });
  assert.equal(woken.game.phase, 'ended');
  assert.equal(woken.game.rite!.status, 'complete');
});

void test('the organizer turns the Rite on in the lobby; the vigils come from the secret and the seats alone', async () => {
  const p = pilot({ secret: (round) => `vigils-${round}` });
  // Another seat may not; the organizer may, and everyone is told.
  await assert.rejects(
    p.table.act(seat(2), { action: 'automaticRite', enabled: true }, 900),
    /organizer/,
  );
  await p.table.act(seat(1), { action: 'automaticRite', enabled: true }, 900);
  assert.equal(tableNotice(p.table.game)?.rite, true);
  for (const n of [1, 2])
    assert.equal(seen(p.table, n, 901).storyteller?.rite, true);
  assert.equal(p.table.game.rite?.plans.length, 0);
  assert.equal(automaticLobbyIssue(p.table.game), '');
  const lobby = structuredClone(p.table.game);
  await start(p, 1_000);
  const g = p.table.game;
  const r = g.rite!;
  assert.ok(certifiedRite(r.config));
  // Every seat is in exactly one vigil of two to four, and each puzzle was
  // picked before the first night.
  assert.deepEqual(
    r.plans.flatMap((v) => v.members).sort(),
    g.players.map((q) => q.id).sort(),
  );
  assert.ok(
    r.plans.every((v) => v.members.length >= 2 && v.members.length <= 4),
  );
  for (const v of r.plans)
    assert.ok(r.prepared?.[`${v.id}:${v.kind}:${v.members.length}`], v.id);
  // The same secret and seats draw the same vigils whatever the deal, and
  // nothing of the secret is kept.
  for (const roles of [g.players.map((q) => q.role), g.players.map(() => '')]) {
    const other = structuredClone(lobby);
    other.players.forEach((q, i) => (q.role = roles[i]));
    drawVigils(other, 'vigils-1', 1_000);
    assert.deepEqual(other.rite!.plans, r.plans);
  }
  assert.ok(!JSON.stringify(g).includes('vigils-1'));
  // Turned off again in the next lobby, the game after has none.
  const off = structuredClone(lobby);
  setAutomaticRite(off, false);
  assert.equal(off.rite, undefined);
});

void test('only the listed Rite is played', () => {
  const lobby = standardLobby(8, 1, undefined, 'organizer-account');
  const listed = structuredClone(lobby);
  setAutomaticRite(listed, true);
  assert.equal(automaticLobbyIssue(listed), '');
  // Fewer listed puzzles (a switch turned one off) are still the list.
  assert.ok(certifiedRite({ ...AUTOMATIC_RITE, patterns: ['lab'] }));
  for (const config of [
    { ...AUTOMATIC_RITE, timed: false },
    { ...AUTOMATIC_RITE, patterns: ['board', 'grid'] as const },
    { ...AUTOMATIC_RITE, patterns: [] },
    { ...AUTOMATIC_RITE, threshold: 0.25 },
    { ...AUTOMATIC_RITE, windowSeconds: 300 },
  ]) {
    const g = structuredClone(listed);
    g.rite!.config = { ...config, patterns: [...config.patterns] };
    assert.equal(certifiedRite(g.rite!.config), false, JSON.stringify(config));
    assert.match(automaticLobbyIssue(g), /its own Night Rite/);
  }
  // A dealt game is handed to the server only with every seat in a vigil.
  const dealt = organizedLanterns();
  const unplaced = structuredClone(dealt);
  unplaced.rite = structuredClone(listed.rite);
  assert.equal(automaticIssue(unplaced), 'table-kind');
  drawVigils(unplaced, 'listed', 0);
  assert.equal(automaticIssue(unplaced), '');
  assert.deepEqual(AUTOMATIC_RITE_SEATS, [5, 6, 7, 8, 9, 10]);
});

void test('every listed table size plays the Rite to a result, completed or not, with no stop [slow]', async () => {
  for (const seats of AUTOMATIC_RITE_SEATS)
    for (const rite of [true, false]) {
      const p = pilot({ seats, secret: (round) => `rite-${seats}-${round}` });
      await p.table.act(
        seat(1),
        { action: 'automaticRite', enabled: true },
        900,
      );
      await playOut(p, await start(p, 1_000), { execute: 'others', rite });
      const g = p.table.game;
      const name = `${seats} seats, ${rite ? 'played' : 'untouched'}`;
      assert.equal(g.phase, 'ended', name);
      assert.equal(p.table.meta.director, undefined, name);
      assert.equal(g.rite!.status === 'complete', rite, name);
      const refreshed = p.table.record!.opportunities!.some(
        (o) => o.category === 'refresh',
      );
      if (!rite) assert.equal(refreshed, false, name);
    }
});
