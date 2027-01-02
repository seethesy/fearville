// The roles of Horrors of Fearville as Standard deals them, played: the
// Vigilante, Pastor and Succubus at a table an AI Storyteller runs, and a
// running Standard game that holds roles Standard no longer deals.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../lib/game/engine.ts';
import { guessableRoles } from '../lib/game/notebook.ts';
import { claimIssue, claimRoles } from '../lib/game/online/claims.ts';
import {
  dealtRoles,
  newGame,
  newOnline,
  newPlayer,
  role,
  rolesWith,
  scriptRoles,
  setupCounts,
  type Game,
} from '../lib/game/types.ts';
import { randomRoleSet } from '../lib/game/random-role-set.ts';
import { roleTips } from '../lib/game/role-tips.ts';
import { view } from '../lib/game/view.ts';
import { aiSettings, only, play } from './ai-table.ts';
import {
  host,
  pilot,
  playOut,
  seat,
  seen,
  start,
  type Pilot,
} from './pilot-table.ts';
import { secretsFor } from './rehearsal.ts';
import { seeded } from './setup-picks.ts';

const NOW = 1_000;
const MOVED_IN = ['vigilante', 'pastor', 'succubus'];

// ---- Vigilante, Pastor and Succubus at Standard ---------------------------

void test('a new table takes the roles of its version by hand and at random', () => {
  const plus = Object.values(NOW_PLUS);
  for (const script of ['horrors', 'horrorsPlus'] as const) {
    const g = newGame('NEW', 'Host');
    g.script = script;
    g.players = Array.from({ length: 10 }, (_, i) =>
      newPlayer('P' + (i + 1), i + 1),
    );
    const choose = (id: string) =>
      execute(g, host, { action: 'setRoleSet', roles: [id], curses: [] }, NOW);
    for (const id of MOVED_IN) assert.doesNotThrow(() => choose(id), id);
    for (const id of plus)
      if (script === 'horrors')
        assert.throws(() => choose(id), /from this script/);
      else assert.doesNotThrow(() => choose(id), id);
    const drawn = new Set<string>();
    const random = seeded(1);
    for (let i = 0; i < 80; i++)
      for (const id of randomRoleSet({
        script,
        players: 10,
        counts: setupCounts(g)!,
        cursed: 2,
        random,
      })!.roles)
        drawn.add(id);
    for (const id of MOVED_IN) assert.ok(drawn.has(id), `${script}: ${id}`);
    for (const id of plus)
      assert.equal(drawn.has(id), script === 'horrorsPlus', `${script}: ${id}`);
  }
});

void test('Standard tables with a Vigilante, a Pastor and a Succubus play to their end with an AI Storyteller, a declared kill included', () => {
  const seenHere = { kill: 0, visit: 0, swayed: 0, spared: 0 };
  const missing = () => Object.values(seenHere).some((times) => !times);
  // Twelve games, and more until each of these has happened.
  for (let i = 0; i < 60 && (i < 12 || missing()); i++) {
    const { match, events } = play(
      aiSettings('horrors', 10, `standard-${i}`, {
        roles: {
          from: 'picked',
          roles: [
            'doctor',
            'judge',
            'detective',
            'hoflibrarian',
            'teacher',
            'vigilante',
            'pastor',
            'executioner',
            'succubus',
            'monster',
          ],
          curses: ['vengeful', 'sinful'],
        },
      }),
    );
    const label = `standard-${i}`;
    assert.equal(match.game.script, 'horrors');
    const [end] = only(events, 'end');
    assert.equal(end.ending.kind, 'won', label);
    assert.deepEqual(only(events, 'check'), [], label);
    const id = (r: string) => match.game.players.find((p) => p.role === r)!.id;
    for (const r of only(events, 'ruling')) {
      assert.equal(r.what, 'kill', label);
      assert.equal(r.seat, id('vigilante'), label);
      if (!r.works) continue;
      seenHere.kill++;
      const target = match.game.players.find((p) => p.id === r.target)!;
      assert.equal(target.publicAlive, false, label);
    }
    // One kill a game, whatever came of it.
    assert.ok(only(events, 'ruling').length <= 1, label);
    seenHere.visit += only(events, 'visit').filter(
      (e) => e.role === 'succubus' && e.targets.length,
    ).length;
    for (const b of only(events, 'ballot'))
      if (b.swayed) {
        seenHere.swayed++;
        assert.equal(b.swayed.by, id('succubus'), label);
      }
    seenHere.spared += only(events, 'death').filter(
      (e) => !e.died && /Pastor/.test(e.spared ?? ''),
    ).length;
  }
  for (const [what, times] of Object.entries(seenHere))
    assert.ok(times > 0, `no game had a ${what}`);
});

void test('at a Standard table the server runs, every seat is offered the declaration and the Vigilante’s kill ends the game when it finds the Horror', async () => {
  const [secret] = secretsFor('horrors-9-locked-doors', 1, 'vigilante');
  const p = pilot({ seats: 9, secret: () => secret });
  let now = await start(p, NOW);
  now = await playOut(p, now, {
    execute: 'others',
    until: () => p.table.game.day === 1 && p.table.game.phase !== 'night',
  });
  // Every seat has the same button; only the Vigilante's declaration is true.
  for (const n of p.seats)
    assert.ok(
      seen(p.table, n, now).controls.some(
        (c) => c.action === 'vigilanteDeclare' && !c.reason,
      ),
    );
  await playOut(p, now, { execute: 'monster', kill: 1 });
  const g = p.table.game;
  assert.equal(g.director?.pause, undefined);
  assert.equal(g.phase, 'ended');
  assert.match(g.winner!, /^Good/);
  assert.ok(!g.execution, 'the kill ended it, not an execution');
  assert.equal(
    g.players.filter((x) => role(x.role)?.team === 'demon' && x.alive).length,
    0,
  );
});

// ---- A running Standard game with roles Standard no longer deals -----------

const NOW_PLUS: Record<string, string> = {
  succubus: 'sphinx',
  watchman: 'tracker',
  teacher: 'hunter',
};
/** Puts the Nightstalker, Tracker and Hunter into a game that has begun. */
function asDealtBefore(g: Game) {
  for (const p of g.players)
    if (NOW_PLUS[p.role]) p.role = p.shown = NOW_PLUS[p.role];
}
async function runningBefore(): Promise<{ p: Pilot; now: number }> {
  // The Amnesiac is somebody else, so all three players know their role.
  for (const secret of secretsFor('horrors-8-lanterns', 8, 'running')) {
    const p = pilot({ seats: 8, secret: () => secret });
    const now = await start(p, NOW);
    const cursed = p.table.game.players.find((x) => x.curse)!;
    if (NOW_PLUS[cursed.role]) continue;
    asDealtBefore(p.table.game);
    return { p, now };
  }
  throw Error('Every deal gave the curse to one of the three.');
}

void test('a running Standard game with a Nightstalker, a Hunter and a Tracker opens, and only their own player is shown them', async () => {
  const { p, now } = await runningBefore();
  const g = p.table.game;
  assert.equal(g.script, 'horrors');
  for (const id of Object.values(NOW_PLUS)) {
    const holder = g.players.find((x) => x.role === id)!;
    const name = role(id)!.name;
    const mine = seen(p.table, holder.seat, now);
    assert.equal(mine.character?.id, id);
    assert.equal(mine.character!.description, role(id)!.description);
    assert.deepEqual(mine.character!.tips, roleTips('horrors', id));
    // Their own Notes and claims list the role; nobody else's do.
    assert.ok(claimRoles(g.script, 8, mine.character!.id).some(isRole(id)));
    assert.ok(!claimRoles(g.script, 8).some(isRole(id)));
    for (const x of g.players) {
      if (x === holder || x.role === 'sphinx' || x.role === 'monster') continue;
      const other = JSON.stringify(seen(p.table, x.seat, now));
      assert.ok(!other.includes(name), `${x.role} is shown a ${name}`);
      assert.ok(!other.includes(`"${id}"`), `${x.role} is shown ${id}`);
    }
  }
  // A Storyteller running the same game is offered every role in it.
  const manual = structuredClone(g);
  delete manual.director;
  delete manual.automatic;
  const all = dealtRoles(manual).map((r) => r.id);
  for (const id of Object.values(NOW_PLUS)) assert.ok(all.includes(id), id);
  assert.ok(!all.includes('mayor'));
  assert.ok(view(manual, host, 1, now).controls.length);
  assert.doesNotThrow(() =>
    execute(
      manual,
      host,
      {
        action: 'edit',
        player: manual.players[0].id,
        name: 'Renamed',
        role: manual.players[0].role,
      },
      now,
    ),
  );
});

void test('the AI Storyteller plays a running Standard game with a Nightstalker, a Hunter and a Tracker on to its end', async () => {
  const { p, now } = await runningBefore();
  const roles = p.table.game.players.map((x) => x.role);
  await playOut(p, now, { execute: 'others' });
  const g = p.table.game;
  assert.equal(g.director?.pause, undefined);
  assert.equal(g.phase, 'ended');
  assert.ok(g.winner);
  assert.deepEqual(
    g.players.map((x) => x.role),
    roles,
  );
});

const isRole = (id: string) => (r: { id: string }) => r.id === id;

void test('the roles listed at a table are its version’s, with those already known to the reader', () => {
  const standard = scriptRoles('horrors').map((r) => r.id);
  for (const id of MOVED_IN) assert.ok(standard.includes(id), id);
  for (const id of Object.values(NOW_PLUS)) assert.ok(!standard.includes(id));
  assert.deepEqual(
    rolesWith('horrors', []).map((r) => r.id),
    standard,
  );
  assert.deepEqual(
    rolesWith('horrors', ['hunter', undefined, 'nobody'])
      .map((r) => r.id)
      .filter((id) => !standard.includes(id)),
    ['hunter'],
  );
  assert.equal(
    rolesWith('horrorsPlus', ['hunter']).length,
    scriptRoles('horrorsPlus').length,
  );
  // Notes keep a role that was marked, and the one written on the seat.
  const ids = guessableRoles(
    'horrors',
    { roles: { tracker: 1 } },
    'hunter',
  ).listed.map((r) => r.id);
  assert.ok(ids.includes('hunter') && ids.includes('tracker'));
  // A lobby lists what it can deal, whatever its seats still hold.
  assert.deepEqual(
    dealtRoles({
      script: 'horrors',
      phase: 'lobby',
      players: [],
    }).map((r) => r.id),
    standard,
  );
});

void test('a claim to a Plus role is taken at a Standard table from the player who has it, and an Amnesiac learns nothing by trying', async () => {
  const { p, now } = await runningBefore();
  await playOut(p, now, {
    execute: 'others',
    until: () => p.table.game.phase === 'discovery',
  });
  const g = p.table.game;
  g.online = newOnline();
  const claim = { kind: 'role', role: 'hunter' } as const;
  const holder = g.players.find((x) => x.role === 'hunter')!;
  const other = g.players.find((x) => x.role === 'hoflibrarian')!;
  assert.equal(claimIssue(g, seat(holder.seat), claim), '');
  assert.ok(claimIssue(g, seat(other.seat), claim));
  holder.curse = 'amnesiac';
  assert.ok(claimIssue(g, seat(holder.seat), claim));
});
